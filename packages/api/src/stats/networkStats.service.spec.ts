import { Test, TestingModule } from "@nestjs/testing";
import { BadRequestException } from "@nestjs/common";
import { getRepositoryToken } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { NetworkStatsService } from "./networkStats.service";
import { Block } from "../block/block.entity";
import { Transaction } from "../transaction/entities/transaction.entity";
import { Transfer } from "../transfer/transfer.entity";
import { Address } from "../address/address.entity";
import { Token } from "../token/token.entity";

type RawOneResult = { total?: string; txs?: string; spanSeconds?: string; blocks?: string };
type RawManyResult = Array<{ day: Date | string; count: string }>;

interface QueryBuilderMock {
  select: jest.Mock;
  addSelect: jest.Mock;
  from: jest.Mock;
  innerJoin: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  groupBy: jest.Mock;
  orderBy: jest.Mock;
  subQuery: jest.Mock;
  setParameters: jest.Mock;
  getQuery: jest.Mock;
  getParameters: jest.Mock;
  getRawOne: jest.Mock<Promise<RawOneResult | undefined>>;
  getRawMany: jest.Mock<Promise<RawManyResult>>;
  connection: { createQueryBuilder: jest.Mock };
}

function buildQb(): QueryBuilderMock {
  const qb: Partial<QueryBuilderMock> = {};
  qb.select = jest.fn().mockReturnValue(qb);
  qb.addSelect = jest.fn().mockReturnValue(qb);
  qb.from = jest.fn().mockReturnValue(qb);
  qb.innerJoin = jest.fn().mockReturnValue(qb);
  qb.where = jest.fn((arg?: unknown) => {
    if (typeof arg === "function") {
      (arg as (qb: QueryBuilderMock) => unknown)(qb as QueryBuilderMock);
    }
    return qb;
  }) as unknown as jest.Mock;
  qb.andWhere = jest.fn().mockReturnValue(qb);
  qb.groupBy = jest.fn().mockReturnValue(qb);
  qb.orderBy = jest.fn().mockReturnValue(qb);
  qb.subQuery = jest.fn().mockReturnValue(qb);
  qb.setParameters = jest.fn().mockReturnValue(qb);
  qb.getQuery = jest.fn().mockReturnValue("(sub)");
  qb.getParameters = jest.fn().mockReturnValue({});
  qb.getRawOne = jest.fn();
  qb.getRawMany = jest.fn();
  qb.connection = { createQueryBuilder: jest.fn(() => qb as QueryBuilderMock) };
  return qb as QueryBuilderMock;
}

describe("NetworkStatsService", () => {
  let service: NetworkStatsService;
  let blockQb: QueryBuilderMock;
  let transactionQb: QueryBuilderMock;
  let transferQb: QueryBuilderMock;
  let addressQb: QueryBuilderMock;
  let tokenQb: QueryBuilderMock;
  let blockRepo: Repository<Block>;
  let transactionRepo: Repository<Transaction>;
  let transferRepo: Repository<Transfer>;
  let tokenRepo: Repository<Token>;

  beforeEach(async () => {
    blockQb = buildQb();
    transactionQb = buildQb();
    transferQb = buildQb();
    addressQb = buildQb();
    tokenQb = buildQb();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NetworkStatsService,
        {
          provide: getRepositoryToken(Block),
          useValue: { createQueryBuilder: jest.fn(() => blockQb) },
        },
        {
          provide: getRepositoryToken(Transaction),
          useValue: { createQueryBuilder: jest.fn(() => transactionQb) },
        },
        {
          provide: getRepositoryToken(Transfer),
          useValue: { createQueryBuilder: jest.fn(() => transferQb) },
        },
        {
          provide: getRepositoryToken(Address),
          useValue: { createQueryBuilder: jest.fn(() => addressQb) },
        },
        {
          provide: getRepositoryToken(Token),
          useValue: { createQueryBuilder: jest.fn(() => tokenQb), count: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<NetworkStatsService>(NetworkStatsService);
    blockRepo = module.get<Repository<Block>>(getRepositoryToken(Block));
    transactionRepo = module.get<Repository<Transaction>>(getRepositoryToken(Transaction));
    transferRepo = module.get<Repository<Transfer>>(getRepositoryToken(Transfer));
    tokenRepo = module.get<Repository<Token>>(getRepositoryToken(Token));
  });

  describe("getTps", () => {
    it("returns zero tps when the window has no time span", async () => {
      blockQb.getRawOne.mockResolvedValueOnce({ txs: "0", spanSeconds: "0", blocks: "0" });
      expect(await service.getTps()).toEqual({ tps: 0, windowSeconds: 0, blocks: 0 });
      expect(blockRepo.createQueryBuilder).toHaveBeenCalledWith("block");
    });

    it("computes tps for the sampled window", async () => {
      blockQb.getRawOne.mockResolvedValueOnce({ txs: "300", spanSeconds: "60", blocks: "100" });
      expect(await service.getTps()).toEqual({ tps: 5, windowSeconds: 60, blocks: 100 });
    });

    it("defaults numeric fields to zero when row is missing", async () => {
      blockQb.getRawOne.mockResolvedValueOnce(undefined);
      expect(await service.getTps()).toEqual({ tps: 0, windowSeconds: 0, blocks: 0 });
    });
  });

  describe("range handling", () => {
    it("defaults to a 30-day window ending today when both bounds are omitted", async () => {
      transactionQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getTransactionsDaily();
      expect(result).toHaveLength(30);
    });

    it("honours explicit from and to bounds inclusively", async () => {
      transactionQb.getRawMany.mockResolvedValueOnce([
        { day: new Date("2024-01-01T00:00:00.000Z"), count: "2" },
        { day: "2024-01-03", count: "5" },
      ]);
      const result = await service.getTransactionsDaily("2024-01-01", "2024-01-03");
      expect(result).toEqual([
        { day: "2024-01-01", count: 2 },
        { day: "2024-01-02", count: 0 },
        { day: "2024-01-03", count: 5 },
      ]);
    });

    it("accepts only 'from' and defaults 'to' to today", async () => {
      transactionQb.getRawMany.mockResolvedValueOnce([]);
      const today = new Date();
      const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 2))
        .toISOString()
        .slice(0, 10);
      const result = await service.getTransactionsDaily(from);
      expect(result).toHaveLength(3);
    });

    it("accepts only 'to' and defaults 'from' to 29 days prior", async () => {
      transactionQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getTransactionsDaily(undefined, "2024-01-31");
      expect(result).toHaveLength(30);
      expect(result[0].day).toBe("2024-01-02");
      expect(result[result.length - 1].day).toBe("2024-01-31");
    });

    it("rejects a malformed from string", async () => {
      await expect(service.getTransactionsDaily("nope")).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects a malformed to string", async () => {
      await expect(service.getTransactionsDaily(undefined, "2024/01/01")).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects an impossible calendar date", async () => {
      await expect(service.getTransactionsDaily("2024-02-30")).rejects.toBeInstanceOf(BadRequestException);
    });

    it("rejects when from is after to", async () => {
      await expect(service.getTransactionsDaily("2024-02-10", "2024-02-01")).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it("rejects ranges larger than 366 days", async () => {
      await expect(service.getTransactionsDaily("2023-01-01", "2024-12-31")).rejects.toBeInstanceOf(
        BadRequestException
      );
    });
  });

  describe("memoization", () => {
    it("reuses cached values within the ttl", async () => {
      blockQb.getRawOne.mockResolvedValueOnce({ txs: "100", spanSeconds: "10", blocks: "50" });
      const first = await service.getTps();
      const second = await service.getTps();
      expect(first).toEqual(second);
      expect(blockQb.getRawOne).toHaveBeenCalledTimes(1);
    });

    it("re-queries after the ttl expires", async () => {
      blockQb.getRawOne
        .mockResolvedValueOnce({ txs: "100", spanSeconds: "10", blocks: "50" })
        .mockResolvedValueOnce({ txs: "200", spanSeconds: "10", blocks: "50" });
      const nowSpy = jest.spyOn(Date, "now");
      nowSpy.mockReturnValueOnce(0).mockReturnValueOnce(10_000).mockReturnValueOnce(10_000);
      const first = await service.getTps();
      const second = await service.getTps();
      expect(first.tps).not.toEqual(second.tps);
      expect(blockQb.getRawOne).toHaveBeenCalledTimes(2);
      nowSpy.mockRestore();
    });
  });

  describe("getActiveAccountsDaily", () => {
    it("returns distinct originators per day with gaps filled", async () => {
      transactionQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "3" }]);
      const result = await service.getActiveAccountsDaily("2024-01-01", "2024-01-02");
      expect(result).toEqual([
        { day: "2024-01-01", count: 3 },
        { day: "2024-01-02", count: 0 },
      ]);
      expect(transactionRepo.createQueryBuilder).toHaveBeenCalledWith("tx");
    });
  });

  describe("getTotalAccounts", () => {
    it("returns the distinct originator count", async () => {
      transactionQb.getRawOne.mockResolvedValueOnce({ total: "42" });
      expect(await service.getTotalAccounts()).toEqual({ total: 42 });
    });

    it("returns zero when no rows exist", async () => {
      transactionQb.getRawOne.mockResolvedValueOnce(undefined);
      expect(await service.getTotalAccounts()).toEqual({ total: 0 });
    });
  });

  describe("getTotalAccountsDaily", () => {
    it("wraps the first-seen series with a running total seeded from the anchor", async () => {
      transactionQb.getRawOne.mockResolvedValueOnce({ total: "10" });
      transactionQb.getRawMany.mockResolvedValueOnce([
        { day: "2024-01-01", count: "2" },
        { day: "2024-01-02", count: "3" },
      ]);
      const result = await service.getTotalAccountsDaily("2024-01-01", "2024-01-03");
      expect(result).toEqual([
        { day: "2024-01-01", cumulative: 12 },
        { day: "2024-01-02", cumulative: 15 },
        { day: "2024-01-03", cumulative: 15 },
      ]);
    });

    it("defaults the anchor to zero when no rows exist", async () => {
      transactionQb.getRawOne.mockResolvedValueOnce(undefined);
      transactionQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getTotalAccountsDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 0 }]);
    });
  });

  describe("getNewContractsDaily", () => {
    it("groups contract creations by day", async () => {
      addressQb.getRawMany.mockResolvedValueOnce([{ day: "2024-02-01", count: "4" }]);
      const result = await service.getNewContractsDaily("2024-02-01", "2024-02-01");
      expect(result).toEqual([{ day: "2024-02-01", count: 4 }]);
    });
  });

  describe("getTotalContracts", () => {
    it("returns the contract count", async () => {
      addressQb.getRawOne.mockResolvedValueOnce({ total: "7" });
      expect(await service.getTotalContracts()).toEqual({ total: 7 });
    });

    it("returns zero when no rows are found", async () => {
      addressQb.getRawOne.mockResolvedValueOnce(undefined);
      expect(await service.getTotalContracts()).toEqual({ total: 0 });
    });
  });

  describe("getTotalContractsDaily", () => {
    it("returns a running total seeded from the pre-range anchor", async () => {
      addressQb.getRawOne.mockResolvedValueOnce({ total: "5" });
      addressQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "1" }]);
      const result = await service.getTotalContractsDaily("2024-01-01", "2024-01-02");
      expect(result).toEqual([
        { day: "2024-01-01", cumulative: 6 },
        { day: "2024-01-02", cumulative: 6 },
      ]);
    });

    it("handles a missing anchor row", async () => {
      addressQb.getRawOne.mockResolvedValueOnce(undefined);
      addressQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getTotalContractsDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 0 }]);
    });
  });

  describe("getTotalErc20Tokens", () => {
    it("returns the token count", async () => {
      (tokenRepo.count as jest.Mock).mockResolvedValueOnce(8);
      expect(await service.getTotalErc20Tokens()).toEqual({ total: 8 });
    });
  });

  describe("getTotalErc20TokensDaily", () => {
    it("produces the cumulative series for ERC20 tokens", async () => {
      tokenQb.getRawOne.mockResolvedValueOnce({ total: "2" });
      tokenQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "3" }]);
      const result = await service.getTotalErc20TokensDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 5 }]);
    });

    it("handles missing anchor", async () => {
      tokenQb.getRawOne.mockResolvedValueOnce(undefined);
      tokenQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getTotalErc20TokensDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 0 }]);
    });
  });

  describe("getNewErc20TokensDaily", () => {
    it("produces daily counts with gap filling", async () => {
      tokenQb.getRawMany.mockResolvedValueOnce([{ day: "2024-03-01", count: "1" }]);
      const result = await service.getNewErc20TokensDaily("2024-03-01", "2024-03-02");
      expect(result).toEqual([
        { day: "2024-03-01", count: 1 },
        { day: "2024-03-02", count: 0 },
      ]);
    });
  });

  describe("getTransfersDaily", () => {
    it("filters by token type and non-fee transfers", async () => {
      transferQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "9" }]);
      const result = await service.getTransfersDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", count: 9 }]);
      expect(transferRepo.createQueryBuilder).toHaveBeenCalledWith("tr");
    });
  });

  describe("getTotalTransfers", () => {
    it("returns the total count of fungible transfers", async () => {
      transferQb.getRawOne.mockResolvedValueOnce({ total: "250" });
      expect(await service.getTotalTransfers()).toEqual({ total: 250 });
    });

    it("returns zero when the query returns no row", async () => {
      transferQb.getRawOne.mockResolvedValueOnce(undefined);
      expect(await service.getTotalTransfers()).toEqual({ total: 0 });
    });
  });

  describe("getTotalTransfersDaily", () => {
    it("wraps the daily series with a running total", async () => {
      transferQb.getRawOne.mockResolvedValueOnce({ total: "10" });
      transferQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "5" }]);
      const result = await service.getTotalTransfersDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 15 }]);
    });

    it("handles missing anchor", async () => {
      transferQb.getRawOne.mockResolvedValueOnce(undefined);
      transferQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getTotalTransfersDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 0 }]);
    });
  });

  describe("getNftContractsTotal", () => {
    it("returns the distinct ERC721 address count", async () => {
      transferQb.getRawOne.mockResolvedValueOnce({ total: "3" });
      expect(await service.getNftContractsTotal()).toEqual({ total: 3 });
    });

    it("returns zero when no rows exist", async () => {
      transferQb.getRawOne.mockResolvedValueOnce(undefined);
      expect(await service.getNftContractsTotal()).toEqual({ total: 0 });
    });
  });

  describe("getNftContractsTotalDaily", () => {
    it("returns a cumulative first-seen series for NFT contracts", async () => {
      transferQb.getRawOne.mockResolvedValueOnce({ total: "1" });
      transferQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "2" }]);
      const result = await service.getNftContractsTotalDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 3 }]);
    });

    it("handles missing anchor", async () => {
      transferQb.getRawOne.mockResolvedValueOnce(undefined);
      transferQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getNftContractsTotalDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 0 }]);
    });
  });

  describe("getNftTransfersDaily", () => {
    it("produces daily NFT transfer counts", async () => {
      transferQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "6" }]);
      const result = await service.getNftTransfersDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", count: 6 }]);
    });
  });

  describe("getNftTransfersTotal", () => {
    it("returns the total NFT transfer count", async () => {
      transferQb.getRawOne.mockResolvedValueOnce({ total: "99" });
      expect(await service.getNftTransfersTotal()).toEqual({ total: 99 });
    });

    it("returns zero when no row exists", async () => {
      transferQb.getRawOne.mockResolvedValueOnce(undefined);
      expect(await service.getNftTransfersTotal()).toEqual({ total: 0 });
    });
  });

  describe("getNftTransfersTotalDaily", () => {
    it("wraps the daily NFT series with a running total", async () => {
      transferQb.getRawOne.mockResolvedValueOnce({ total: "5" });
      transferQb.getRawMany.mockResolvedValueOnce([{ day: "2024-01-01", count: "4" }]);
      const result = await service.getNftTransfersTotalDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 9 }]);
    });

    it("handles missing anchor", async () => {
      transferQb.getRawOne.mockResolvedValueOnce(undefined);
      transferQb.getRawMany.mockResolvedValueOnce([]);
      const result = await service.getNftTransfersTotalDaily("2024-01-01", "2024-01-01");
      expect(result).toEqual([{ day: "2024-01-01", cumulative: 0 }]);
    });
  });
});
