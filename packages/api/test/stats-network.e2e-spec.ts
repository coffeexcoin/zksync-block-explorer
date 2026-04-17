import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { Repository } from "typeorm";
import { getRepositoryToken } from "@nestjs/typeorm";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/configureApp";
import { BlockDetails } from "../src/block/blockDetails.entity";
import { BlockStatus } from "../src/block/block.entity";
import { Transaction } from "../src/transaction/entities/transaction.entity";
import { Transfer, TransferType } from "../src/transfer/transfer.entity";
import { Address } from "../src/address/address.entity";
import { Token, TokenType } from "../src/token/token.entity";

describe("NetworkStatsController (e2e)", () => {
  let app: INestApplication;
  let blockRepository: Repository<BlockDetails>;
  let transactionRepository: Repository<Transaction>;
  let transferRepository: Repository<Transfer>;
  let addressRepository: Repository<Address>;
  let tokenRepository: Repository<Token>;

  const day1 = new Date("2024-01-01T12:00:00.000Z");
  const day2 = new Date("2024-01-02T12:00:00.000Z");
  const day3 = new Date("2024-01-03T12:00:00.000Z");

  const addrA = "0x" + "a".repeat(40);
  const addrB = "0x" + "b".repeat(40);
  const addrC = "0x" + "c".repeat(40);
  const contractX = "0x" + "1".repeat(40);
  const contractY = "0x" + "2".repeat(40);
  const erc20A = "0x" + "e".repeat(40);
  const erc20B = "0x" + "f".repeat(40);
  const nftA = "0x" + "d".repeat(40);

  const insertBlock = async (number: number, timestamp: Date, l1 = 0, l2 = 0) => {
    await blockRepository.insert({
      number,
      hash: "0x" + number.toString(16).padStart(64, "0"),
      timestamp,
      gasLimit: "0",
      gasUsed: "0",
      baseFeePerGas: "100",
      extraData: "0x",
      l1TxCount: l1,
      l2TxCount: l2,
      miner: "0x0000000000000000000000000000000000000000",
      status: BlockStatus.Sealed,
    });
  };

  const insertTx = async (index: number, blockNumber: number, from: string, to: string, receivedAt: Date) => {
    const hash = "0x" + index.toString(16).padStart(64, "0");
    await transactionRepository.insert({
      hash,
      to,
      from,
      transactionIndex: index,
      data: "0x",
      value: "0x0",
      fee: "0x0",
      nonce: index,
      blockNumber,
      blockHash: "0x" + blockNumber.toString(16).padStart(64, "0"),
      receivedAt,
      isL1Originated: false,
      receiptStatus: 1,
      gasLimit: "0",
      gasPrice: "0",
      type: 0,
    });
  };

  const insertAddress = async (address: string, createdInBlockNumber: number | null, bytecode = "0x") => {
    await addressRepository.insert({
      address,
      bytecode,
      ...(createdInBlockNumber !== null ? { createdInBlockNumber } : {}),
    });
  };

  const insertToken = async (l2Address: string, blockNumber: number, symbol: string) => {
    await tokenRepository.insert({
      l2Address,
      symbol,
      name: symbol,
      decimals: 18,
      blockNumber,
      logIndex: 0,
    } as never);
  };

  const insertTransfer = async (
    from: string,
    to: string,
    tokenAddress: string,
    tokenType: TokenType,
    type: TransferType,
    blockNumber: number,
    timestamp: Date,
    logIndex: number,
    txIndex = 0,
    isFeeOrRefund = false
  ) => {
    await transferRepository.insert({
      from,
      to,
      fromToMin: from < to ? from : to,
      fromToMax: from < to ? to : from,
      blockNumber,
      timestamp: timestamp.toISOString(),
      transactionIndex: txIndex,
      amount: "1",
      tokenAddress,
      type,
      tokenType,
      isFeeOrRefund,
      logIndex,
      isInternal: false,
    } as never);
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule.build()],
    }).compile();

    app = moduleFixture.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();

    blockRepository = app.get<Repository<BlockDetails>>(getRepositoryToken(BlockDetails));
    transactionRepository = app.get<Repository<Transaction>>(getRepositoryToken(Transaction));
    transferRepository = app.get<Repository<Transfer>>(getRepositoryToken(Transfer));
    addressRepository = app.get<Repository<Address>>(getRepositoryToken(Address));
    tokenRepository = app.get<Repository<Token>>(getRepositoryToken(Token));

    await insertBlock(1, day1, 0, 2);
    await insertBlock(2, day2, 0, 3);
    await insertBlock(3, day3, 0, 1);

    // Day 1: A -> B and A -> C (2 txs, A is sole originator)
    await insertTx(1, 1, addrA, addrB, day1);
    await insertTx(2, 1, addrA, addrC, day1);
    // Day 2: B -> A, C -> B, A -> B (3 txs, 3 distinct originators)
    await insertTx(3, 2, addrB, addrA, day2);
    await insertTx(4, 2, addrC, addrB, day2);
    await insertTx(5, 2, addrA, addrB, day2);
    // Day 3: B -> C (1 tx)
    await insertTx(6, 3, addrB, addrC, day3);

    await insertAddress(addrA, null);
    await insertAddress(addrB, null);
    await insertAddress(addrC, null);
    await insertAddress(contractX, 1, "0xbeef");
    await insertAddress(contractY, 2, "0xbeef");
    await insertAddress(erc20A, 1, "0xbeef");
    await insertAddress(erc20B, 2, "0xbeef");
    await insertAddress(nftA, 2, "0xbeef");

    await insertToken(erc20A, 1, "TKA");
    await insertToken(erc20B, 2, "TKB");

    // Day 1: 2 ERC20 transfers on erc20A, 1 fee
    await insertTransfer(addrA, addrB, erc20A, TokenType.ERC20, TransferType.Transfer, 1, day1, 0);
    await insertTransfer(addrA, addrC, erc20A, TokenType.ERC20, TransferType.Transfer, 1, day1, 1);
    await insertTransfer(addrA, addrB, erc20A, TokenType.ERC20, TransferType.Fee, 1, day1, 2, 0, true);
    // Day 2: 1 ERC20 transfer + 2 NFT transfers on nftA
    await insertTransfer(addrB, addrA, erc20B, TokenType.ERC20, TransferType.Transfer, 2, day2, 0);
    await insertTransfer(addrA, addrB, nftA, TokenType.ERC721, TransferType.Transfer, 2, day2, 1);
    await insertTransfer(addrB, addrC, nftA, TokenType.ERC721, TransferType.Transfer, 2, day2, 2);
    // Day 3: 1 NFT transfer
    await insertTransfer(addrC, addrA, nftA, TokenType.ERC721, TransferType.Transfer, 3, day3, 0);
  });

  afterAll(async () => {
    await transferRepository.createQueryBuilder().delete().execute();
    await tokenRepository.createQueryBuilder().delete().execute();
    await transactionRepository.createQueryBuilder().delete().execute();
    await addressRepository.createQueryBuilder().delete().execute();
    await blockRepository.createQueryBuilder().delete().execute();
    await app.close();
  });

  describe("GET /stats/network/tps", () => {
    it("returns tps sampled across the last 100 blocks", () => {
      return request(app.getHttpServer())
        .get("/stats/network/tps")
        .expect(200)
        .expect((res) => {
          expect(res.body.blocks).toBe(3);
          expect(res.body.windowSeconds).toBe(2 * 24 * 60 * 60);
          expect(res.body.tps).toBeCloseTo(6 / res.body.windowSeconds, 10);
        });
    });
  });

  describe("GET /stats/network/transactions/daily", () => {
    it("returns daily transaction counts with gap filling", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transactions/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", count: 2 },
            { day: "2024-01-02", count: 3 },
            { day: "2024-01-03", count: 1 },
          ]);
        });
    });

    it("rejects malformed from", () => {
      return request(app.getHttpServer()).get("/stats/network/transactions/daily?from=invalid").expect(400);
    });
  });

  describe("GET /stats/network/accounts/active/daily", () => {
    it("counts distinct originators per day", () => {
      return request(app.getHttpServer())
        .get("/stats/network/accounts/active/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", count: 1 },
            { day: "2024-01-02", count: 3 },
            { day: "2024-01-03", count: 1 },
          ]);
        });
    });
  });

  describe("GET /stats/network/accounts/total", () => {
    it("returns distinct originators cumulative to date", () => {
      return request(app.getHttpServer())
        .get("/stats/network/accounts/total")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual({ total: 3 });
        });
    });
  });

  describe("GET /stats/network/accounts/total/daily", () => {
    it("returns cumulative distinct originators over the window", () => {
      return request(app.getHttpServer())
        .get("/stats/network/accounts/total/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", cumulative: 1 },
            { day: "2024-01-02", cumulative: 3 },
            { day: "2024-01-03", cumulative: 3 },
          ]);
        });
    });
  });

  describe("GET /stats/network/contracts/new/daily", () => {
    it("returns new contract deployments per day", () => {
      return request(app.getHttpServer())
        .get("/stats/network/contracts/new/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", count: 2 },
            { day: "2024-01-02", count: 3 },
            { day: "2024-01-03", count: 0 },
          ]);
        });
    });
  });

  describe("GET /stats/network/contracts/total", () => {
    it("returns total contracts deployed", () => {
      return request(app.getHttpServer())
        .get("/stats/network/contracts/total")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual({ total: 5 });
        });
    });
  });

  describe("GET /stats/network/contracts/total/daily", () => {
    it("returns the running total of contracts", () => {
      return request(app.getHttpServer())
        .get("/stats/network/contracts/total/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", cumulative: 2 },
            { day: "2024-01-02", cumulative: 5 },
            { day: "2024-01-03", cumulative: 5 },
          ]);
        });
    });
  });

  describe("GET /stats/network/tokens/erc20/total", () => {
    it("returns total ERC20 tokens tracked", () => {
      return request(app.getHttpServer())
        .get("/stats/network/tokens/erc20/total")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual({ total: 2 });
        });
    });
  });

  describe("GET /stats/network/tokens/erc20/new/daily", () => {
    it("returns daily new ERC20 token counts", () => {
      return request(app.getHttpServer())
        .get("/stats/network/tokens/erc20/new/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", count: 1 },
            { day: "2024-01-02", count: 1 },
            { day: "2024-01-03", count: 0 },
          ]);
        });
    });
  });

  describe("GET /stats/network/tokens/erc20/total/daily", () => {
    it("returns cumulative ERC20 tokens", () => {
      return request(app.getHttpServer())
        .get("/stats/network/tokens/erc20/total/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", cumulative: 1 },
            { day: "2024-01-02", cumulative: 2 },
            { day: "2024-01-03", cumulative: 2 },
          ]);
        });
    });
  });

  describe("GET /stats/network/transfers/daily", () => {
    it("returns fungible transfer counts excluding fees and NFTs", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transfers/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", count: 2 },
            { day: "2024-01-02", count: 1 },
            { day: "2024-01-03", count: 0 },
          ]);
        });
    });
  });

  describe("GET /stats/network/transfers/total", () => {
    it("returns total fungible transfers", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transfers/total")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual({ total: 3 });
        });
    });
  });

  describe("GET /stats/network/transfers/total/daily", () => {
    it("returns cumulative fungible transfers over the window", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transfers/total/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", cumulative: 2 },
            { day: "2024-01-02", cumulative: 3 },
            { day: "2024-01-03", cumulative: 3 },
          ]);
        });
    });
  });

  describe("GET /stats/network/tokens/nft/total", () => {
    it("returns distinct ERC721 token addresses", () => {
      return request(app.getHttpServer())
        .get("/stats/network/tokens/nft/total")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual({ total: 1 });
        });
    });
  });

  describe("GET /stats/network/tokens/nft/total/daily", () => {
    it("returns cumulative NFT contracts over the window", () => {
      return request(app.getHttpServer())
        .get("/stats/network/tokens/nft/total/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", cumulative: 0 },
            { day: "2024-01-02", cumulative: 1 },
            { day: "2024-01-03", cumulative: 1 },
          ]);
        });
    });
  });

  describe("GET /stats/network/transfers/nft/daily", () => {
    it("returns daily NFT transfer counts", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transfers/nft/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", count: 0 },
            { day: "2024-01-02", count: 2 },
            { day: "2024-01-03", count: 1 },
          ]);
        });
    });
  });

  describe("GET /stats/network/transfers/nft/total", () => {
    it("returns total NFT transfers", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transfers/nft/total")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual({ total: 3 });
        });
    });
  });

  describe("GET /stats/network/transfers/nft/total/daily", () => {
    it("returns cumulative NFT transfers over the window", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transfers/nft/total/daily?from=2024-01-01&to=2024-01-03")
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            { day: "2024-01-01", cumulative: 0 },
            { day: "2024-01-02", cumulative: 2 },
            { day: "2024-01-03", cumulative: 3 },
          ]);
        });
    });
  });

  describe("range validation", () => {
    it("rejects from > to", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transactions/daily?from=2024-02-10&to=2024-02-01")
        .expect(400);
    });

    it("rejects ranges over 366 days", () => {
      return request(app.getHttpServer())
        .get("/stats/network/transactions/daily?from=2023-01-01&to=2024-12-31")
        .expect(400);
    });
  });
});
