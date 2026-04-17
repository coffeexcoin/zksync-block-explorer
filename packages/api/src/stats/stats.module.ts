import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { StatsController } from "./stats.controller";
import { NetworkStatsController } from "./networkStats.controller";
import { NetworkStatsService } from "./networkStats.service";
import { BlockModule } from "../block/block.module";
import { TransactionModule } from "../transaction/transaction.module";
import { Block } from "../block/block.entity";
import { Transaction } from "../transaction/entities/transaction.entity";
import { Transfer } from "../transfer/transfer.entity";
import { Address } from "../address/address.entity";
import { Token } from "../token/token.entity";

@Module({
  imports: [BlockModule, TransactionModule, TypeOrmModule.forFeature([Block, Transaction, Transfer, Address, Token])],
  controllers: [StatsController, NetworkStatsController],
  providers: [NetworkStatsService],
})
export class StatsModule {}
