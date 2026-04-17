import { Test, TestingModule } from "@nestjs/testing";
import { mock } from "jest-mock-extended";
import { NetworkStatsController } from "./networkStats.controller";
import { NetworkStatsService } from "./networkStats.service";

describe("NetworkStatsController", () => {
  let service: NetworkStatsService;
  let controller: NetworkStatsController;

  beforeEach(async () => {
    service = mock<NetworkStatsService>();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [NetworkStatsController],
      providers: [{ provide: NetworkStatsService, useValue: service }],
    }).compile();

    controller = module.get<NetworkStatsController>(NetworkStatsController);
  });

  const range = { from: "2024-01-01", to: "2024-01-07" };

  it("delegates tps", async () => {
    (service.getTps as jest.Mock).mockResolvedValue({ tps: 1, windowSeconds: 2, blocks: 3 });
    expect(await controller.getTps()).toEqual({ tps: 1, windowSeconds: 2, blocks: 3 });
    expect(service.getTps).toHaveBeenCalledTimes(1);
  });

  it("delegates transactions daily", async () => {
    (service.getTransactionsDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTransactionsDaily(range);
    expect(service.getTransactionsDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates active accounts daily", async () => {
    (service.getActiveAccountsDaily as jest.Mock).mockResolvedValue([]);
    await controller.getActiveAccountsDaily(range);
    expect(service.getActiveAccountsDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates total accounts", async () => {
    (service.getTotalAccounts as jest.Mock).mockResolvedValue({ total: 5 });
    expect(await controller.getTotalAccounts()).toEqual({ total: 5 });
  });

  it("delegates total accounts daily", async () => {
    (service.getTotalAccountsDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTotalAccountsDaily(range);
    expect(service.getTotalAccountsDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates new contracts daily", async () => {
    (service.getNewContractsDaily as jest.Mock).mockResolvedValue([]);
    await controller.getNewContractsDaily(range);
    expect(service.getNewContractsDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates total contracts", async () => {
    (service.getTotalContracts as jest.Mock).mockResolvedValue({ total: 9 });
    expect(await controller.getTotalContracts()).toEqual({ total: 9 });
  });

  it("delegates total contracts daily", async () => {
    (service.getTotalContractsDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTotalContractsDaily(range);
    expect(service.getTotalContractsDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates total erc20 tokens", async () => {
    (service.getTotalErc20Tokens as jest.Mock).mockResolvedValue({ total: 4 });
    expect(await controller.getTotalErc20Tokens()).toEqual({ total: 4 });
  });

  it("delegates total erc20 tokens daily", async () => {
    (service.getTotalErc20TokensDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTotalErc20TokensDaily(range);
    expect(service.getTotalErc20TokensDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates new erc20 tokens daily", async () => {
    (service.getNewErc20TokensDaily as jest.Mock).mockResolvedValue([]);
    await controller.getNewErc20TokensDaily(range);
    expect(service.getNewErc20TokensDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates transfers daily", async () => {
    (service.getTransfersDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTransfersDaily(range);
    expect(service.getTransfersDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates total transfers", async () => {
    (service.getTotalTransfers as jest.Mock).mockResolvedValue({ total: 11 });
    expect(await controller.getTotalTransfers()).toEqual({ total: 11 });
  });

  it("delegates total transfers daily", async () => {
    (service.getTotalTransfersDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTotalTransfersDaily(range);
    expect(service.getTotalTransfersDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates nft contracts total", async () => {
    (service.getNftContractsTotal as jest.Mock).mockResolvedValue({ total: 2 });
    expect(await controller.getNftContractsTotal()).toEqual({ total: 2 });
  });

  it("delegates nft contracts total daily", async () => {
    (service.getNftContractsTotalDaily as jest.Mock).mockResolvedValue([]);
    await controller.getNftContractsTotalDaily(range);
    expect(service.getNftContractsTotalDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates nft transfers daily", async () => {
    (service.getNftTransfersDaily as jest.Mock).mockResolvedValue([]);
    await controller.getNftTransfersDaily(range);
    expect(service.getNftTransfersDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("delegates nft transfers total", async () => {
    (service.getNftTransfersTotal as jest.Mock).mockResolvedValue({ total: 7 });
    expect(await controller.getNftTransfersTotal()).toEqual({ total: 7 });
  });

  it("delegates nft transfers total daily", async () => {
    (service.getNftTransfersTotalDaily as jest.Mock).mockResolvedValue([]);
    await controller.getNftTransfersTotalDaily(range);
    expect(service.getNftTransfersTotalDaily).toHaveBeenCalledWith("2024-01-01", "2024-01-07");
  });

  it("passes undefined range values through", async () => {
    (service.getTransactionsDaily as jest.Mock).mockResolvedValue([]);
    await controller.getTransactionsDaily({} as never);
    expect(service.getTransactionsDaily).toHaveBeenCalledWith(undefined, undefined);
  });
});
