import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export const campaignListOptions = orpc.campaigns.list.queryOptions();
export const catalogOptions = orpc.campaigns.catalog.queryOptions();
export const useCampaigns = () => useQuery(campaignListOptions);
export const useCatalog = (enabled = true) => useQuery({ ...catalogOptions, refetchInterval: 15000, retry: false, enabled });
