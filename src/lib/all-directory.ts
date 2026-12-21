import { SELLER_CATEGORY_IDS, type CategoryId, type Shop } from "./data.ts";
import { rankForYou } from "./shelves.ts";

export const DIRECTORY_PREVIEW = 6;

export type DirectoryRank = Parameters<typeof rankForYou>[1];

export function categoryMembers(shops: Shop[], id: string) {
  return shops.filter((shop) => !shop.offAisle && (shop.category === id || (shop.categories ?? []).includes(id as CategoryId)));
}

export function directoryPreview(shops: Shop[], id: string, rank: DirectoryRank) {
  const members = categoryMembers(shops, id);
  const rows = rankForYou(members, { ...rank, photoGate: false }).slice(0, DIRECTORY_PREVIEW);
  return { count: members.length, rows, more: members.length > DIRECTORY_PREVIEW };
}

export function directoryGroups(shops: Shop[], rank: DirectoryRank) {
  return SELLER_CATEGORY_IDS.map((id) => ({ id, ...directoryPreview(shops, id, rank) }));
}
