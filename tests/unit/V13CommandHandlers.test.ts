import type { Transaction } from "sequelize";
import { describe, expect, it, vi } from "vitest";
import {
  registerV13Commands,
  type V13CommandDependencies,
} from "../../src/application/commands/registerV13Commands.js";
import type { CommandResult } from "../../src/application/presentation/CommandResult.js";
import type { ClientConnection } from "../../src/application/ports/ClientConnection.js";
import type { CommandContext } from "../../src/command/CommandDefinition.js";
import { CommandRegistry } from "../../src/command/CommandRegistry.js";

function fixture() {
  const parties = {
    status: vi.fn().mockResolvedValue(["party-status"]),
    create: vi.fn().mockResolvedValue("party-created"),
    invite: vi.fn().mockResolvedValue("party-invited"),
    apply: vi.fn().mockResolvedValue("party-applied"),
    respondInvite: vi.fn().mockResolvedValue("party-responded"),
    reviewApplication: vi.fn().mockResolvedValue("party-reviewed"),
    transfer: vi.fn().mockResolvedValue("party-transferred"),
    setRole: vi.fn().mockResolvedValue("party-role"),
    setReady: vi.fn().mockResolvedValue("party-ready"),
    match: vi.fn().mockResolvedValue("party-matched"),
    leave: vi.fn().mockResolvedValue("party-left"),
  };
  const raids = {
    list: vi.fn(() => ["raid-list"]),
    status: vi.fn().mockResolvedValue(["raid-status"]),
    replay: vi.fn().mockResolvedValue(["raid-replay"]),
    start: vi.fn().mockResolvedValue("raid-started"),
    act: vi.fn().mockResolvedValue("raid-acted"),
    retry: vi.fn().mockResolvedValue("raid-retried"),
    extract: vi.fn().mockResolvedValue("raid-extracted"),
  };
  const multiplayerWorld = {
    list: vi.fn().mockResolvedValue(["world-list"]),
    status: vi.fn().mockResolvedValue(["world-status"]),
    replay: vi.fn().mockResolvedValue(["world-replay"]),
    start: vi.fn().mockResolvedValue("world-started"),
    contribute: vi.fn().mockResolvedValue("world-acted"),
    settle: vi.fn().mockResolvedValue("world-settled"),
  };
  const dependencies = { parties, raids, multiplayerWorld } as unknown as V13CommandDependencies;
  const registry = new CommandRegistry();
  registerV13Commands(registry, dependencies);
  const connection = {
    id: "connection-1",
    channel: "websocket",
    remoteIp: "127.0.0.1",
    remoteAddress: "127.0.0.1:1",
    sendText: vi.fn(),
    sendResult: vi.fn(),
    close: vi.fn(),
  } as unknown as ClientConnection;
  const context = (args: string[]): CommandContext => ({
    requestId: "request-1",
    args,
    transaction: {} as Transaction,
    session: {
      id: "session-1",
      accountId: "account-1",
      characterId: "character-1",
      characterName: "青禾",
      publicId: "ABCDEF1234",
      role: "PLAYER",
      connection,
    },
  });
  const invoke = async (name: string, args: string[] = []): Promise<CommandResult> =>
    registry.get(name)!.handler(context(args));
  const error = async (name: string, args: string[], code: string): Promise<void> => {
    await expect(invoke(name, args)).rejects.toMatchObject({ code });
  };
  return { parties, raids, multiplayerWorld, registry, invoke, error };
}

describe("v1.3 multiplayer command handlers", () => {
  it("分派组队全生命周期并校验参数", async () => {
    const test = fixture();
    expect((await test.invoke("party")).lines).toContain("party-status");
    expect((await test.invoke("party", ["创建", "raid-1"])).type).toBe("success");
    await test.error("party", ["invite"], "PARTY_TARGET_REQUIRED");
    expect((await test.invoke("party", ["邀请", "player"])).type).toBe("success");
    await test.error("party", ["apply"], "PARTY_ID_REQUIRED");
    expect((await test.invoke("party", ["申请", "party-1"])).type).toBe("success");
    expect((await test.invoke("party", ["接受"])).type).toBe("success");
    expect((await test.invoke("party", ["拒绝"])).type).toBe("success");
    await test.error("party", ["approve"], "PARTY_TARGET_REQUIRED");
    expect((await test.invoke("party", ["批准", "player"])).type).toBe("success");
    expect((await test.invoke("party", ["reject", "player"])).type).toBe("success");
    await test.error("party", ["transfer"], "PARTY_TARGET_REQUIRED");
    expect((await test.invoke("party", ["转让", "player"])).type).toBe("success");
    await test.error("party", ["role"], "PARTY_ROLE_REQUIRED");
    expect((await test.invoke("party", ["定位", "support", "player"])).type).toBe("success");
    expect((await test.invoke("party", ["准备", "off"])).type).toBe("success");
    expect(test.parties.setReady).toHaveBeenLastCalledWith("character-1", false, expect.any(Object));
    await test.error("party", ["match"], "TEAM_RAID_REQUIRED");
    expect((await test.invoke("party", ["匹配", "raid-1"])).type).toBe("success");
    expect((await test.invoke("party", ["退出"])).type).toBe("success");
    await test.error("party", ["invalid"], "PARTY_ACTION_INVALID");
  });

  it("分派团队秘境行动、重试、撤离和重放", async () => {
    const test = fixture();
    expect((await test.invoke("raid", ["列表"])).lines).toContain("raid-list");
    expect((await test.invoke("raid")).lines).toContain("raid-status");
    expect((await test.invoke("raid", ["重放"])).lines).toContain("raid-replay");
    await test.error("raid", ["start"], "TEAM_RAID_REQUIRED");
    expect((await test.invoke("raid", ["开始", "raid-1"])).type).toBe("success");
    await test.error("raid", ["act"], "RAID_ACTION_REQUIRED");
    expect((await test.invoke("raid", ["行动", "attack"])).type).toBe("success");
    expect((await test.invoke("raid", ["重试"])).type).toBe("success");
    expect((await test.invoke("raid", ["撤离"])).type).toBe("success");
    await test.error("raid", ["invalid"], "TEAM_RAID_ACTION_INVALID");
  });

  it("分派世界首领与公共事件操作", async () => {
    const test = fixture();
    expect((await test.invoke("worldplay")).lines).toContain("world-list");
    await test.error("worldplay", ["status"], "MULTIPLAYER_INSTANCE_REQUIRED");
    expect((await test.invoke("worldplay", ["状态", "instance-1"])).lines).toContain("world-status");
    await test.error("worldplay", ["replay"], "MULTIPLAYER_INSTANCE_REQUIRED");
    expect((await test.invoke("worldplay", ["重放", "instance-1"])).lines).toContain("world-replay");
    await test.error("worldplay", ["start"], "MULTIPLAYER_DEFINITION_REQUIRED");
    expect((await test.invoke("worldplay", ["开始", "boss-1"])).type).toBe("success");
    await test.error("worldplay", ["act", "instance-1"], "MULTIPLAYER_ACTION_USAGE");
    expect((await test.invoke("worldplay", ["行动", "instance-1", "attack"])).type).toBe("success");
    await test.error("worldplay", ["settle"], "MULTIPLAYER_INSTANCE_REQUIRED");
    expect((await test.invoke("worldplay", ["结算", "instance-1"])).type).toBe("success");
    await test.error("worldplay", ["invalid"], "MULTIPLAYER_ACTION_INVALID");
  });
});
