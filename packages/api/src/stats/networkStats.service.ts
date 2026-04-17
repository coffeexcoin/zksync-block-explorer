import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { Block } from "../block/block.entity";
import { Transaction } from "../transaction/entities/transaction.entity";
import { Transfer, TransferType } from "../transfer/transfer.entity";
import { Address } from "../address/address.entity";
import { Token, TokenType } from "../token/token.entity";
import { DailyCountDto, DailyCumulativeDto, TotalDto, TpsDto } from "./networkStats.dto";

const TPS_WINDOW_BLOCKS = 100;
const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 366;

const TTL = {
  TPS_MS: 5_000,
  DAILY_MS: 60_000,
  TOTAL_MS: 30_000,
};

type Resolved = { from: Date; to: Date };

type CacheEntry<T> = { value: T; expiresAt: number };

@Injectable()
export class NetworkStatsService {
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  public constructor(
    @InjectRepository(Block) private readonly blockRepository: Repository<Block>,
    @InjectRepository(Transaction) private readonly transactionRepository: Repository<Transaction>,
    @InjectRepository(Transfer) private readonly transferRepository: Repository<Transfer>,
    @InjectRepository(Address) private readonly addressRepository: Repository<Address>,
    @InjectRepository(Token) private readonly tokenRepository: Repository<Token>
  ) {}

  public async getTps(): Promise<TpsDto> {
    return this.memoize("tps", TTL.TPS_MS, async () => {
      const row = await this.blockRepository
        .createQueryBuilder("block")
        .select("COALESCE(SUM(block.l1TxCount + block.l2TxCount), 0)", "txs")
        .addSelect(`COALESCE(EXTRACT(EPOCH FROM (MAX(block.timestamp) - MIN(block.timestamp))), 0)`, "spanSeconds")
        .addSelect("COUNT(*)", "blocks")
        .where(
          (qb) =>
            `block.number > (${qb
              .subQuery()
              .select("COALESCE(MAX(b.number), 0) - :window")
              .from(Block, "b")
              .getQuery()})`,
          { window: TPS_WINDOW_BLOCKS }
        )
        .getRawOne<{ txs: string; spanSeconds: string; blocks: string }>();

      const txs = Number(row?.txs ?? 0);
      const windowSeconds = Number(row?.spanSeconds ?? 0);
      const blocks = Number(row?.blocks ?? 0);
      const tps = windowSeconds > 0 ? txs / windowSeconds : 0;
      return { tps, windowSeconds, blocks };
    });
  }

  public async getTransactionsDaily(from?: string, to?: string): Promise<DailyCountDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(`tx-daily:${range.from.toISOString()}:${range.to.toISOString()}`, TTL.DAILY_MS, async () => {
      const rows = await this.transactionRepository
        .createQueryBuilder("tx")
        .select(`date_trunc('day', tx.receivedAt AT TIME ZONE 'UTC')`, "day")
        .addSelect("COUNT(*)", "count")
        .where(`tx.receivedAt >= :from AND tx.receivedAt < :to`, {
          from: range.from,
          to: range.to,
        })
        .groupBy("day")
        .orderBy("day", "ASC")
        .getRawMany<{ day: Date | string; count: string }>();

      return fillDailyCount(rows, range);
    });
  }

  public async getActiveAccountsDaily(from?: string, to?: string): Promise<DailyCountDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `acct-active-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const rows = await this.transactionRepository
          .createQueryBuilder("tx")
          .innerJoin(Block, "b", "b.number = tx.blockNumber")
          .select(`date_trunc('day', b.timestamp AT TIME ZONE 'UTC')`, "day")
          .addSelect(`COUNT(DISTINCT tx.from)`, "count")
          .where(`b.timestamp >= :from AND b.timestamp < :to`, { from: range.from, to: range.to })
          .groupBy("day")
          .orderBy("day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();

        return fillDailyCount(rows, range);
      }
    );
  }

  public async getTotalAccounts(): Promise<TotalDto> {
    return this.memoize("acct-total", TTL.TOTAL_MS, async () => {
      const row = await this.transactionRepository
        .createQueryBuilder("tx")
        .select(`COUNT(DISTINCT tx.from)`, "total")
        .getRawOne<{ total: string }>();
      return { total: Number(row?.total ?? 0) };
    });
  }

  public async getTotalAccountsDaily(from?: string, to?: string): Promise<DailyCumulativeDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `acct-total-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const firstSeenQb = this.transactionRepository
          .createQueryBuilder("tx")
          .innerJoin(Block, "b", "b.number = tx.blockNumber")
          .select(`tx.from`, "from")
          .addSelect(`MIN(date_trunc('day', b.timestamp AT TIME ZONE 'UTC'))`, "day")
          .groupBy(`tx.from`);

        const anchor = await firstSeenQb.connection
          .createQueryBuilder()
          .select("COUNT(*)", "total")
          .from(`(${firstSeenQb.getQuery()})`, "fs")
          .where(`fs.day < :from`, { from: range.from })
          .setParameters(firstSeenQb.getParameters())
          .getRawOne<{ total: string }>();

        const rows = await firstSeenQb.connection
          .createQueryBuilder()
          .select("fs.day", "day")
          .addSelect("COUNT(*)", "count")
          .from(`(${firstSeenQb.getQuery()})`, "fs")
          .where(`fs.day >= :from AND fs.day < :to`, { from: range.from, to: range.to })
          .setParameters(firstSeenQb.getParameters())
          .groupBy("fs.day")
          .orderBy("fs.day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();

        return buildCumulative(rows, range, Number(anchor?.total ?? 0));
      }
    );
  }

  public async getNewContractsDaily(from?: string, to?: string): Promise<DailyCountDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `contracts-new-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const rows = await this.addressRepository
          .createQueryBuilder("addr")
          .innerJoin(Block, "b", "b.number = addr.createdInBlockNumber")
          .select(`date_trunc('day', b.timestamp AT TIME ZONE 'UTC')`, "day")
          .addSelect("COUNT(*)", "count")
          .where(`LENGTH(addr.bytecode) > 0`)
          .andWhere(`b.timestamp >= :from AND b.timestamp < :to`, { from: range.from, to: range.to })
          .groupBy("day")
          .orderBy("day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();
        return fillDailyCount(rows, range);
      }
    );
  }

  public async getTotalContracts(): Promise<TotalDto> {
    return this.memoize("contracts-total", TTL.TOTAL_MS, async () => {
      const row = await this.addressRepository
        .createQueryBuilder("addr")
        .select("COUNT(*)", "total")
        .where(`LENGTH(addr.bytecode) > 0`)
        .getRawOne<{ total: string }>();
      return { total: Number(row?.total ?? 0) };
    });
  }

  public async getTotalContractsDaily(from?: string, to?: string): Promise<DailyCumulativeDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `contracts-total-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const [anchor, rows] = await Promise.all([
          this.addressRepository
            .createQueryBuilder("addr")
            .innerJoin(Block, "b", "b.number = addr.createdInBlockNumber")
            .select("COUNT(*)", "total")
            .where(`LENGTH(addr.bytecode) > 0`)
            .andWhere(`b.timestamp < :from`, { from: range.from })
            .getRawOne<{ total: string }>(),
          this.addressRepository
            .createQueryBuilder("addr")
            .innerJoin(Block, "b", "b.number = addr.createdInBlockNumber")
            .select(`date_trunc('day', b.timestamp AT TIME ZONE 'UTC')`, "day")
            .addSelect("COUNT(*)", "count")
            .where(`LENGTH(addr.bytecode) > 0`)
            .andWhere(`b.timestamp >= :from AND b.timestamp < :to`, { from: range.from, to: range.to })
            .groupBy("day")
            .orderBy("day", "ASC")
            .getRawMany<{ day: Date | string; count: string }>(),
        ]);
        return buildCumulative(rows, range, Number(anchor?.total ?? 0));
      }
    );
  }

  public async getTotalErc20Tokens(): Promise<TotalDto> {
    return this.memoize("erc20-total", TTL.TOTAL_MS, async () => {
      const total = await this.tokenRepository.count();
      return { total };
    });
  }

  public async getTotalErc20TokensDaily(from?: string, to?: string): Promise<DailyCumulativeDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `erc20-total-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const [anchor, rows] = await Promise.all([
          this.tokenRepository
            .createQueryBuilder("tok")
            .innerJoin(Block, "b", "b.number = tok.blockNumber")
            .select("COUNT(*)", "total")
            .where(`b.timestamp < :from`, { from: range.from })
            .getRawOne<{ total: string }>(),
          this.tokenRepository
            .createQueryBuilder("tok")
            .innerJoin(Block, "b", "b.number = tok.blockNumber")
            .select(`date_trunc('day', b.timestamp AT TIME ZONE 'UTC')`, "day")
            .addSelect("COUNT(*)", "count")
            .where(`b.timestamp >= :from AND b.timestamp < :to`, { from: range.from, to: range.to })
            .groupBy("day")
            .orderBy("day", "ASC")
            .getRawMany<{ day: Date | string; count: string }>(),
        ]);
        return buildCumulative(rows, range, Number(anchor?.total ?? 0));
      }
    );
  }

  public async getNewErc20TokensDaily(from?: string, to?: string): Promise<DailyCountDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `erc20-new-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const rows = await this.tokenRepository
          .createQueryBuilder("tok")
          .innerJoin(Block, "b", "b.number = tok.blockNumber")
          .select(`date_trunc('day', b.timestamp AT TIME ZONE 'UTC')`, "day")
          .addSelect("COUNT(*)", "count")
          .where(`b.timestamp >= :from AND b.timestamp < :to`, { from: range.from, to: range.to })
          .groupBy("day")
          .orderBy("day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();
        return fillDailyCount(rows, range);
      }
    );
  }

  public async getTransfersDaily(from?: string, to?: string): Promise<DailyCountDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `transfers-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const rows = await this.transferRepository
          .createQueryBuilder("tr")
          .select(`date_trunc('day', tr.timestamp AT TIME ZONE 'UTC')`, "day")
          .addSelect("COUNT(*)", "count")
          .where(`tr.tokenType IN (:...types)`, { types: [TokenType.BaseToken, TokenType.ERC20] })
          .andWhere(`tr.type = :type`, { type: TransferType.Transfer })
          .andWhere(`tr.timestamp >= :from AND tr.timestamp < :to`, { from: range.from, to: range.to })
          .groupBy("day")
          .orderBy("day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();
        return fillDailyCount(rows, range);
      }
    );
  }

  public async getTotalTransfers(): Promise<TotalDto> {
    return this.memoize("transfers-total", TTL.TOTAL_MS, async () => {
      const row = await this.transferRepository
        .createQueryBuilder("tr")
        .select("COUNT(*)", "total")
        .where(`tr.tokenType IN (:...types)`, { types: [TokenType.BaseToken, TokenType.ERC20] })
        .andWhere(`tr.type = :type`, { type: TransferType.Transfer })
        .getRawOne<{ total: string }>();
      return { total: Number(row?.total ?? 0) };
    });
  }

  public async getTotalTransfersDaily(from?: string, to?: string): Promise<DailyCumulativeDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `transfers-total-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const [anchor, rows] = await Promise.all([
          this.transferRepository
            .createQueryBuilder("tr")
            .select("COUNT(*)", "total")
            .where(`tr.tokenType IN (:...types)`, { types: [TokenType.BaseToken, TokenType.ERC20] })
            .andWhere(`tr.type = :type`, { type: TransferType.Transfer })
            .andWhere(`tr.timestamp < :from`, { from: range.from })
            .getRawOne<{ total: string }>(),
          this.transferRepository
            .createQueryBuilder("tr")
            .select(`date_trunc('day', tr.timestamp AT TIME ZONE 'UTC')`, "day")
            .addSelect("COUNT(*)", "count")
            .where(`tr.tokenType IN (:...types)`, { types: [TokenType.BaseToken, TokenType.ERC20] })
            .andWhere(`tr.type = :type`, { type: TransferType.Transfer })
            .andWhere(`tr.timestamp >= :from AND tr.timestamp < :to`, { from: range.from, to: range.to })
            .groupBy("day")
            .orderBy("day", "ASC")
            .getRawMany<{ day: Date | string; count: string }>(),
        ]);
        return buildCumulative(rows, range, Number(anchor?.total ?? 0));
      }
    );
  }

  public async getNftContractsTotal(): Promise<TotalDto> {
    return this.memoize("nft-contracts-total", TTL.TOTAL_MS, async () => {
      const row = await this.transferRepository
        .createQueryBuilder("tr")
        .select(`COUNT(DISTINCT tr.tokenAddress)`, "total")
        .where(`tr.tokenType = :type`, { type: TokenType.ERC721 })
        .getRawOne<{ total: string }>();
      return { total: Number(row?.total ?? 0) };
    });
  }

  public async getNftContractsTotalDaily(from?: string, to?: string): Promise<DailyCumulativeDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `nft-contracts-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const firstSeenQb = this.transferRepository
          .createQueryBuilder("tr")
          .select("tr.tokenAddress", "tokenAddress")
          .addSelect(`MIN(date_trunc('day', tr.timestamp AT TIME ZONE 'UTC'))`, "day")
          .where(`tr.tokenType = :type`, { type: TokenType.ERC721 })
          .groupBy("tr.tokenAddress");

        const anchor = await firstSeenQb.connection
          .createQueryBuilder()
          .select("COUNT(*)", "total")
          .from(`(${firstSeenQb.getQuery()})`, "fs")
          .where(`fs.day < :from`, { from: range.from })
          .setParameters(firstSeenQb.getParameters())
          .getRawOne<{ total: string }>();

        const rows = await firstSeenQb.connection
          .createQueryBuilder()
          .select("fs.day", "day")
          .addSelect("COUNT(*)", "count")
          .from(`(${firstSeenQb.getQuery()})`, "fs")
          .where(`fs.day >= :from AND fs.day < :to`, { from: range.from, to: range.to })
          .setParameters(firstSeenQb.getParameters())
          .groupBy("fs.day")
          .orderBy("fs.day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();

        return buildCumulative(rows, range, Number(anchor?.total ?? 0));
      }
    );
  }

  public async getNftTransfersDaily(from?: string, to?: string): Promise<DailyCountDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `nft-transfers-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const rows = await this.transferRepository
          .createQueryBuilder("tr")
          .select(`date_trunc('day', tr.timestamp AT TIME ZONE 'UTC')`, "day")
          .addSelect("COUNT(*)", "count")
          .where(`tr.tokenType = :type`, { type: TokenType.ERC721 })
          .andWhere(`tr.timestamp >= :from AND tr.timestamp < :to`, { from: range.from, to: range.to })
          .groupBy("day")
          .orderBy("day", "ASC")
          .getRawMany<{ day: Date | string; count: string }>();
        return fillDailyCount(rows, range);
      }
    );
  }

  public async getNftTransfersTotal(): Promise<TotalDto> {
    return this.memoize("nft-transfers-total", TTL.TOTAL_MS, async () => {
      const row = await this.transferRepository
        .createQueryBuilder("tr")
        .select("COUNT(*)", "total")
        .where(`tr.tokenType = :type`, { type: TokenType.ERC721 })
        .getRawOne<{ total: string }>();
      return { total: Number(row?.total ?? 0) };
    });
  }

  public async getNftTransfersTotalDaily(from?: string, to?: string): Promise<DailyCumulativeDto[]> {
    const range = this.resolveRange(from, to);
    return this.memoize(
      `nft-transfers-total-daily:${range.from.toISOString()}:${range.to.toISOString()}`,
      TTL.DAILY_MS,
      async () => {
        const [anchor, rows] = await Promise.all([
          this.transferRepository
            .createQueryBuilder("tr")
            .select("COUNT(*)", "total")
            .where(`tr.tokenType = :type`, { type: TokenType.ERC721 })
            .andWhere(`tr.timestamp < :from`, { from: range.from })
            .getRawOne<{ total: string }>(),
          this.transferRepository
            .createQueryBuilder("tr")
            .select(`date_trunc('day', tr.timestamp AT TIME ZONE 'UTC')`, "day")
            .addSelect("COUNT(*)", "count")
            .where(`tr.tokenType = :type`, { type: TokenType.ERC721 })
            .andWhere(`tr.timestamp >= :from AND tr.timestamp < :to`, { from: range.from, to: range.to })
            .groupBy("day")
            .orderBy("day", "ASC")
            .getRawMany<{ day: Date | string; count: string }>(),
        ]);
        return buildCumulative(rows, range, Number(anchor?.total ?? 0));
      }
    );
  }

  private resolveRange(from?: string, to?: string): Resolved {
    const toDate = to ? parseDay(to, "to") : utcStartOfToday();
    const toExclusive = addDays(toDate, 1);
    const fromDate = from ? parseDay(from, "from") : addDays(toDate, -(DEFAULT_RANGE_DAYS - 1));

    if (fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException("'from' must be on or before 'to'");
    }
    const rangeDays = Math.round((toExclusive.getTime() - fromDate.getTime()) / DAY_MS);
    if (rangeDays > MAX_RANGE_DAYS) {
      throw new BadRequestException(`Range must not exceed ${MAX_RANGE_DAYS} days`);
    }
    return { from: fromDate, to: toExclusive };
  }

  private async memoize<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const cached = this.cache.get(key) as CacheEntry<T> | undefined;
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const value = await loader();
    this.cache.set(key, { value, expiresAt: now + ttlMs });
    return value;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDay(input: string, field: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  if (!match) {
    throw new BadRequestException(`'${field}' must be in YYYY-MM-DD format`);
  }
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (date.getUTCFullYear() !== Number(y) || date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) {
    throw new BadRequestException(`'${field}' is not a valid calendar date`);
  }
  return date;
}

function utcStartOfToday(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function toDayKey(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function eachDayInRange(range: Resolved): string[] {
  const days: string[] = [];
  const end = range.to.getTime();
  for (let t = range.from.getTime(); t < end; t += DAY_MS) {
    days.push(toDayKey(new Date(t)));
  }
  return days;
}

function fillDailyCount(rows: Array<{ day: Date | string; count: string }>, range: Resolved): DailyCountDto[] {
  const counts = new Map(rows.map((row) => [toDayKey(row.day), Number(row.count)]));
  return eachDayInRange(range).map((day) => ({ day, count: counts.get(day) ?? 0 }));
}

function buildCumulative(
  rows: Array<{ day: Date | string; count: string }>,
  range: Resolved,
  anchor: number
): DailyCumulativeDto[] {
  const counts = new Map(rows.map((row) => [toDayKey(row.day), Number(row.count)]));
  let running = anchor;
  return eachDayInRange(range).map((day) => {
    running += counts.get(day) ?? 0;
    return { day, cumulative: running };
  });
}
