import type { Transaction } from "sequelize";
import { describe, expect, it, vi } from "vitest";
import {
  registerV1Commands,
  type V1CommandDependencies,
} from "../../src/application/commands/registerV1Commands.js";
import type { CommandResult } from "../../src/application/presentation/CommandResult.js";
import type { CommandContext } from "../../src/command/CommandDefinition.js";
import { CommandRegistry } from "../../src/command/CommandRegistry.js";
import type { ClientConnection } from "../../src/application/ports/ClientConnection.js";

function service(methods: Record<string, unknown>): Record<string, unknown> {
  return methods;
}

function fixture() {
  const dependencies = {
    discordBindings: service({
      accountBinding: vi.fn().mockResolvedValue(null),
      createCode: vi.fn().mockResolvedValue({
        code: "BIND-CODE",
        expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      }),
    }),
    tribulation: service({
      list: vi.fn(() => ["tribulation-list"]),
      status: vi.fn().mockResolvedValue("tribulation-status"),
      prepare: vi.fn().mockResolvedValue("tribulation-prepared"),
      advance: vi.fn().mockResolvedValue("tribulation-advanced"),
    }),
    progression: service({
      tutorial: vi.fn().mockResolvedValue(["tutorial"]),
      vitals: vi.fn().mockResolvedValue(["vitals"]),
      daoheartEvents: vi.fn(() => ["daoheart-events"]),
      chooseDaoheart: vi.fn().mockResolvedValue("daoheart-chosen"),
      daoheart: vi.fn().mockResolvedValue(["daoheart"]),
      listMail: vi.fn().mockResolvedValue(["mail-list"]),
      readMail: vi.fn().mockResolvedValue(["mail-read"]),
      claimMail: vi.fn().mockResolvedValue("mail-claimed"),
      heal: vi.fn().mockResolvedValue("healed"),
      achievements: vi.fn().mockResolvedValue(["achievement"]),
    }),
    abilities: service({
      list: vi.fn().mockResolvedValue(["ability-list"]),
      use: vi.fn().mockResolvedValue("ability-used"),
    }),
    caves: service({
      list: vi.fn(() => ["cave-list"]),
      status: vi.fn().mockResolvedValue(["cave-status"]),
      create: vi.fn().mockResolvedValue("cave-created"),
      upgrade: vi.fn().mockResolvedValue("cave-upgraded"),
    }),
    crafting: service({
      recipes: vi.fn(() => ["recipes"]),
      status: vi.fn().mockResolvedValue("craft-status"),
      start: vi.fn().mockResolvedValue("craft-started"),
      settle: vi.fn().mockResolvedValue("craft-settled"),
    }),
    events: service({
      list: vi.fn().mockResolvedValue(["events"]),
      startDynamic: vi.fn().mockResolvedValue("event-started"),
      choose: vi.fn().mockResolvedValue("event-chosen"),
      contribute: vi.fn().mockResolvedValue("event-contributed"),
    }),
    trade: service({
      list: vi.fn().mockResolvedValue(["trades"]),
      offer: vi.fn().mockResolvedValue("trade-offered"),
      accept: vi.fn().mockResolvedValue("trade-accepted"),
      decline: vi.fn().mockResolvedValue("trade-declined"),
      auctionList: vi.fn().mockResolvedValue(["auctions"]),
      auctionSell: vi.fn().mockResolvedValue("auction-listed"),
      auctionBuy: vi.fn().mockResolvedValue("auction-bought"),
      auctionCancel: vi.fn().mockResolvedValue("auction-cancelled"),
    }),
    organizations: service({
      status: vi.fn().mockResolvedValue(["sect-status"]),
      create: vi.fn().mockResolvedValue("sect-created"),
      invite: vi.fn().mockResolvedValue("sect-invited"),
      accept: vi.fn().mockResolvedValue("sect-accepted"),
      appoint: vi.fn().mockResolvedValue("sect-appointed"),
      upgrade: vi.fn().mockResolvedValue("sect-upgraded"),
      warehouse: vi.fn().mockResolvedValue("warehouse-updated"),
      mentor: vi.fn().mockResolvedValue(["mentor"]),
    }),
    timeZone: "Asia/Shanghai",
  } as unknown as V1CommandDependencies;
  const registry = new CommandRegistry();
  registerV1Commands(registry, dependencies);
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
  return { dependencies, registry, invoke, error };
}

describe("v1 command handlers", () => {
  it("分派身份绑定、渡劫、进度、术法和洞府操作", async () => {
    const test = fixture();
    expect((await test.invoke("discord")).lines[0]).toContain("尚未绑定");
    vi.mocked(test.dependencies.discordBindings.accountBinding).mockResolvedValueOnce({
      discordUserId: "123456",
    } as never);
    expect((await test.invoke("discord", ["状态"])).lines[0]).toContain("123456");
    expect((await test.invoke("discord", ["绑定码"])).type).toBe("success");
    await test.error("discord", ["invalid"], "DISCORD_ACTION_INVALID");

    expect((await test.invoke("tribulation", ["列表"])).lines).toContain("tribulation-list");
    expect((await test.invoke("tribulation")).lines).toContain("tribulation-status");
    await test.error("tribulation", ["准备"], "TRIBULATION_REQUIRED");
    expect((await test.invoke("tribulation", ["prepare", "thunder"])).type).toBe("success");
    expect((await test.invoke("tribulation", ["推进"])).type).toBe("success");
    await test.error("tribulation", ["invalid"], "TRIBULATION_ACTION_INVALID");

    expect((await test.invoke("guide")).type).toBe("info");
    expect((await test.invoke("guide", ["下一步"])).type).toBe("info");
    expect((await test.invoke("vitals")).lines).toContain("vitals");

    expect((await test.invoke("ability")).lines).toContain("ability-list");
    await test.error("ability", ["施展"], "ABILITY_REQUIRED");
    expect((await test.invoke("ability", ["use", "flame", "seal"])).type).toBe("success");
    await test.error("ability", ["invalid"], "ABILITY_ACTION_INVALID");

    expect((await test.invoke("cave", ["列表"])).lines).toContain("cave-list");
    expect((await test.invoke("cave")).lines).toContain("cave-status");
    await test.error("cave", ["创建"], "CAVE_REQUIRED");
    expect((await test.invoke("cave", ["create", "quiet", "cave"])).type).toBe("success");
    expect((await test.invoke("cave", ["升级"])).type).toBe("success");
    await test.error("cave", ["invalid"], "CAVE_ACTION_INVALID");
    expect((await test.invoke("time")).lines.join(" ")).toContain("Asia/Shanghai");

    const mutable = (name: string, args: string[]) => {
      const policy = test.registry.get(name)!.mutates;
      return typeof policy === "function" ? policy(args) : policy;
    };
    expect(mutable("discord", ["code"])).toBe(true);
    expect(mutable("discord", ["status"])).toBe(false);
    expect(mutable("ability", ["施展"])).toBe(true);
    expect(mutable("cave", ["升级"])).toBe(true);
  });

  it("分派道心、邮件、治疗、成就与生产操作", async () => {
    const test = fixture();
    expect((await test.invoke("daoheart", ["events"])).lines).toContain("daoheart-events");
    await test.error("daoheart", ["choose"], "DAOHEART_USAGE");
    await test.error("daoheart", ["choose", "event"] , "DAOHEART_USAGE");
    expect((await test.invoke("daoheart", ["选择", "event", "choice"])).type).toBe("success");
    expect((await test.invoke("daoheart")).lines).toContain("daoheart");

    expect((await test.invoke("mail")).lines).toContain("mail-list");
    await test.error("mail", ["read"], "MAIL_ID_REQUIRED");
    expect((await test.invoke("mail", ["查看", "mail-1"])).lines).toContain("mail-read");
    expect((await test.invoke("mail", ["领取", "mail-1"])).type).toBe("success");
    await test.error("mail", ["invalid", "mail-1"], "MAIL_ACTION_INVALID");
    expect((await test.invoke("heal")).type).toBe("success");
    expect((await test.invoke("achievements")).lines).toContain("achievement");
    expect((await test.invoke("recipes")).lines).toContain("recipes");

    expect((await test.invoke("craft")).lines).toContain("craft-status");
    await test.error("craft", ["start"], "RECIPE_REQUIRED");
    expect((await test.invoke("craft", ["开始", "recipe-1"])).type).toBe("success");
    expect((await test.invoke("craft", ["结算"])).type).toBe("success");
    await test.error("craft", ["invalid"], "CRAFT_ACTION_INVALID");
  });

  it("校验并分派动态事件、托管交易和拍卖操作", async () => {
    const test = fixture();
    expect((await test.invoke("events")).lines).toContain("events");
    await test.error("events", ["start"], "EVENT_REQUIRED");
    expect((await test.invoke("events", ["开始", "event-1"])).type).toBe("success");
    await test.error("events", ["choose"], "EVENT_CHOICE_USAGE");
    await test.error("events", ["choose", "instance"] , "EVENT_CHOICE_USAGE");
    expect((await test.invoke("events", ["选择", "instance", "choice"])).type).toBe("success");
    await test.error("events", ["contribute"], "WORLD_EVENT_REQUIRED");
    expect((await test.invoke("events", ["贡献", "world-1"])).type).toBe("success");
    await test.error("events", ["invalid"], "EVENT_ACTION_INVALID");

    expect((await test.invoke("trade")).lines).toContain("trades");
    await test.error("trade", ["offer"], "TRADE_USAGE");
    await test.error("trade", ["offer", "player"], "TRADE_USAGE");
    await test.error("trade", ["offer", "player", "item", "0", "10"], "INVALID_QUANTITY");
    await test.error("trade", ["offer", "player", "item", "1.5", "10"], "INVALID_QUANTITY");
    await test.error("trade", ["offer", "player", "item", "9007199254740992", "10"], "INVALID_QUANTITY");
    await test.error("trade", ["offer", "player", "item", "1", "0"], "INVALID_AMOUNT");
    await test.error("trade", ["offer", "player", "item", "1", "x"], "INVALID_AMOUNT");
    expect((await test.invoke("trade", ["发起", "player", "item", "2", "30"])).type).toBe("success");
    await test.error("trade", ["accept"], "TRADE_ID_REQUIRED");
    expect((await test.invoke("trade", ["接受", "trade-1"])).type).toBe("success");
    expect((await test.invoke("trade", ["拒绝", "trade-1"])).type).toBe("success");
    await test.error("trade", ["invalid", "trade-1"], "TRADE_ACTION_INVALID");

    expect((await test.invoke("auction")).lines).toContain("auctions");
    await test.error("auction", ["sell"], "AUCTION_USAGE");
    await test.error("auction", ["sell", "item", "0", "10"], "INVALID_QUANTITY");
    await test.error("auction", ["sell", "item", "1", "0"], "INVALID_AMOUNT");
    expect((await test.invoke("auction", ["出售", "item", "2", "30"])).type).toBe("success");
    await test.error("auction", ["buy"], "AUCTION_ID_REQUIRED");
    expect((await test.invoke("auction", ["购买", "auction-1"])).type).toBe("success");
    expect((await test.invoke("auction", ["取消", "auction-1"])).type).toBe("success");
    await test.error("auction", ["invalid", "auction-1"], "AUCTION_ACTION_INVALID");
  });

  it("校验并分派宗门仓库与师徒操作", async () => {
    const test = fixture();
    expect((await test.invoke("sect")).lines).toContain("sect-status");
    await test.error("sect", ["create"], "SECT_NAME_REQUIRED");
    expect((await test.invoke("sect", ["创建", "青云宗"])).type).toBe("success");
    await test.error("sect", ["invite"], "SECT_TARGET_REQUIRED");
    expect((await test.invoke("sect", ["邀请", "player"])).type).toBe("success");
    await test.error("sect", ["accept"], "SECT_ID_REQUIRED");
    expect((await test.invoke("sect", ["接受", "sect-1"])).type).toBe("success");
    await test.error("sect", ["appoint", "player"], "SECT_APPOINT_USAGE");
    expect((await test.invoke("sect", ["任命", "player", "elder"])).type).toBe("success");
    await test.error("sect", ["upgrade"], "FACILITY_REQUIRED");
    expect((await test.invoke("sect", ["升级", "hall"])).type).toBe("success");
    await test.error("sect", ["deposit"], "WAREHOUSE_USAGE");
    await test.error("sect", ["deposit", "item", "0"], "INVALID_QUANTITY");
    expect((await test.invoke("sect", ["存入", "item"])).type).toBe("success");
    expect((await test.invoke("sect", ["取出", "item", "2"])).type).toBe("success");
    await test.error("sect", ["invalid"], "SECT_ACTION_INVALID");

    expect((await test.invoke("mentor")).lines).toContain("mentor");
    expect((await test.invoke("mentor", ["收徒", "player"])).type).toBe("info");
    expect(vi.mocked(test.dependencies.organizations.mentor)).toHaveBeenLastCalledWith(
      "character-1",
      "propose",
      "player",
      "request-1",
      expect.any(Object),
    );
  });
});
