import { createHash, randomBytes } from "node:crypto";
import { Op } from "sequelize";
import type { ApiConfig } from "../../bootstrap/config.js";
import { CommandError } from "../../command/CommandError.js";
import {
  AdminSession,
  AdminUser,
  type AdminRole,
} from "../../infrastructure/database/models/V1Models.js";
import { CredentialService } from "../auth/CredentialService.js";

const ROLE_LEVEL: Record<AdminRole, number> = {
  OPERATOR: 0,
  MODERATOR: 1,
  ADMIN: 2,
};

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class AdminAuthService {
  private readonly credentials = new CredentialService();

  constructor(private readonly config: ApiConfig) {}

  async initialize(): Promise<void> {
    const username = this.config.bootstrapUsername.trim().toLocaleLowerCase("en-US");
    const password = this.config.bootstrapPassword;
    if (!username && !password) return;
    if (!username || password.length < 12) {
      throw new Error("ADMIN_BOOTSTRAP_USERNAME 与至少 12 位的 ADMIN_BOOTSTRAP_PASSWORD 必须同时配置。");
    }
    const existing = await AdminUser.findOne({ where: { username } });
    if (existing) return;
    await AdminUser.create({
      username,
      passwordHash: await this.credentials.hash(password),
      role: "ADMIN",
      active: true,
      lastLoginAt: null,
    });
  }

  async login(
    usernameInput: string,
    password: string,
    remoteIp: string,
  ): Promise<{ token: string; expiresAt: Date; user: AdminUser }> {
    const username = usernameInput.trim().toLocaleLowerCase("en-US");
    const user = await AdminUser.findOne({ where: { username, active: true } });
    if (!user || !await this.credentials.verify(password, user.passwordHash)) {
      throw new CommandError("管理员账号或密码不正确。", "ADMIN_CREDENTIALS_INVALID");
    }
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + this.config.adminSessionHours * 60 * 60_000);
    await AdminSession.create({
      adminUserId: user.id,
      tokenHash: tokenHash(token),
      remoteIp,
      expiresAt,
      lastUsedAt: new Date(),
    });
    user.lastLoginAt = new Date();
    await user.save();
    return { token, expiresAt, user };
  }

  async authenticate(token: string): Promise<AdminUser> {
    const session = await AdminSession.findOne({
      where: {
        tokenHash: tokenHash(token),
        expiresAt: { [Op.gt]: new Date() },
      },
    });
    if (!session) throw new CommandError("管理员会话无效或已过期。", "ADMIN_SESSION_INVALID");
    const user = await AdminUser.findByPk(session.adminUserId);
    if (!user?.active) throw new CommandError("管理员账号已停用。", "ADMIN_ACCOUNT_DISABLED");
    session.lastUsedAt = new Date();
    await session.save();
    return user;
  }

  requireRole(user: AdminUser, role: AdminRole): void {
    if (ROLE_LEVEL[user.role] < ROLE_LEVEL[role]) {
      throw new CommandError("管理员权限不足。", "ADMIN_PERMISSION_DENIED");
    }
  }

  async logout(token: string): Promise<void> {
    await AdminSession.destroy({ where: { tokenHash: tokenHash(token) } });
  }
}
