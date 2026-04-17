import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags, ApiOkResponse, ApiExcludeController } from "@nestjs/swagger";
import { swagger } from "../config/featureFlags";
import { NetworkStatsService } from "./networkStats.service";
import { DailyCountDto, DailyCumulativeDto, DateRangeDto, TotalDto, TpsDto } from "./networkStats.dto";

@ApiTags("Stats BFF")
@ApiExcludeController(!swagger.bffEnabled)
@Controller("stats/network")
export class NetworkStatsController {
  public constructor(private readonly networkStatsService: NetworkStatsService) {}

  @Get("tps")
  @ApiOkResponse({ description: "Current transactions-per-second rate", type: TpsDto })
  public getTps(): Promise<TpsDto> {
    return this.networkStatsService.getTps();
  }

  @Get("transactions/daily")
  @ApiOkResponse({ description: "Daily transaction counts", type: DailyCountDto, isArray: true })
  public getTransactionsDaily(@Query() range: DateRangeDto): Promise<DailyCountDto[]> {
    return this.networkStatsService.getTransactionsDaily(range.from, range.to);
  }

  @Get("accounts/active/daily")
  @ApiOkResponse({
    description: "Daily active account counts (distinct tx originators)",
    type: DailyCountDto,
    isArray: true,
  })
  public getActiveAccountsDaily(@Query() range: DateRangeDto): Promise<DailyCountDto[]> {
    return this.networkStatsService.getActiveAccountsDaily(range.from, range.to);
  }

  @Get("accounts/total")
  @ApiOkResponse({ description: "Cumulative distinct tx originators to date", type: TotalDto })
  public getTotalAccounts(): Promise<TotalDto> {
    return this.networkStatsService.getTotalAccounts();
  }

  @Get("accounts/total/daily")
  @ApiOkResponse({
    description: "Cumulative distinct tx originators over time",
    type: DailyCumulativeDto,
    isArray: true,
  })
  public getTotalAccountsDaily(@Query() range: DateRangeDto): Promise<DailyCumulativeDto[]> {
    return this.networkStatsService.getTotalAccountsDaily(range.from, range.to);
  }

  @Get("contracts/new/daily")
  @ApiOkResponse({ description: "Daily new contract deployments", type: DailyCountDto, isArray: true })
  public getNewContractsDaily(@Query() range: DateRangeDto): Promise<DailyCountDto[]> {
    return this.networkStatsService.getNewContractsDaily(range.from, range.to);
  }

  @Get("contracts/total")
  @ApiOkResponse({ description: "Total contracts deployed to date", type: TotalDto })
  public getTotalContracts(): Promise<TotalDto> {
    return this.networkStatsService.getTotalContracts();
  }

  @Get("contracts/total/daily")
  @ApiOkResponse({ description: "Cumulative contracts deployed over time", type: DailyCumulativeDto, isArray: true })
  public getTotalContractsDaily(@Query() range: DateRangeDto): Promise<DailyCumulativeDto[]> {
    return this.networkStatsService.getTotalContractsDaily(range.from, range.to);
  }

  @Get("tokens/erc20/total")
  @ApiOkResponse({ description: "Total ERC20 token contracts tracked", type: TotalDto })
  public getTotalErc20Tokens(): Promise<TotalDto> {
    return this.networkStatsService.getTotalErc20Tokens();
  }

  @Get("tokens/erc20/total/daily")
  @ApiOkResponse({ description: "Cumulative ERC20 token contracts over time", type: DailyCumulativeDto, isArray: true })
  public getTotalErc20TokensDaily(@Query() range: DateRangeDto): Promise<DailyCumulativeDto[]> {
    return this.networkStatsService.getTotalErc20TokensDaily(range.from, range.to);
  }

  @Get("tokens/erc20/new/daily")
  @ApiOkResponse({ description: "Daily new ERC20 token contracts", type: DailyCountDto, isArray: true })
  public getNewErc20TokensDaily(@Query() range: DateRangeDto): Promise<DailyCountDto[]> {
    return this.networkStatsService.getNewErc20TokensDaily(range.from, range.to);
  }

  @Get("transfers/daily")
  @ApiOkResponse({
    description: "Daily fungible token transfers (base token + ERC20, excluding fees/refunds)",
    type: DailyCountDto,
    isArray: true,
  })
  public getTransfersDaily(@Query() range: DateRangeDto): Promise<DailyCountDto[]> {
    return this.networkStatsService.getTransfersDaily(range.from, range.to);
  }

  @Get("transfers/total")
  @ApiOkResponse({ description: "Total fungible transfers to date", type: TotalDto })
  public getTotalTransfers(): Promise<TotalDto> {
    return this.networkStatsService.getTotalTransfers();
  }

  @Get("transfers/total/daily")
  @ApiOkResponse({
    description: "Cumulative fungible transfers over time",
    type: DailyCumulativeDto,
    isArray: true,
  })
  public getTotalTransfersDaily(@Query() range: DateRangeDto): Promise<DailyCumulativeDto[]> {
    return this.networkStatsService.getTotalTransfersDaily(range.from, range.to);
  }

  @Get("tokens/nft/total")
  @ApiOkResponse({
    description: "Total NFT (ERC721) contracts observed. Note: ERC1155 is not currently indexed separately.",
    type: TotalDto,
  })
  public getNftContractsTotal(): Promise<TotalDto> {
    return this.networkStatsService.getNftContractsTotal();
  }

  @Get("tokens/nft/total/daily")
  @ApiOkResponse({
    description: "Cumulative NFT contracts over time (ERC721 only)",
    type: DailyCumulativeDto,
    isArray: true,
  })
  public getNftContractsTotalDaily(@Query() range: DateRangeDto): Promise<DailyCumulativeDto[]> {
    return this.networkStatsService.getNftContractsTotalDaily(range.from, range.to);
  }

  @Get("transfers/nft/daily")
  @ApiOkResponse({ description: "Daily NFT transfers (ERC721 only)", type: DailyCountDto, isArray: true })
  public getNftTransfersDaily(@Query() range: DateRangeDto): Promise<DailyCountDto[]> {
    return this.networkStatsService.getNftTransfersDaily(range.from, range.to);
  }

  @Get("transfers/nft/total")
  @ApiOkResponse({ description: "Total NFT transfers to date (ERC721 only)", type: TotalDto })
  public getNftTransfersTotal(): Promise<TotalDto> {
    return this.networkStatsService.getNftTransfersTotal();
  }

  @Get("transfers/nft/total/daily")
  @ApiOkResponse({
    description: "Cumulative NFT transfers over time (ERC721 only)",
    type: DailyCumulativeDto,
    isArray: true,
  })
  public getNftTransfersTotalDaily(@Query() range: DateRangeDto): Promise<DailyCumulativeDto[]> {
    return this.networkStatsService.getNftTransfersTotalDaily(range.from, range.to);
  }
}
