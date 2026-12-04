/**
 * The three api pairs in the 스펙업 list, each behind its own fail-closed web switch (PM 총괄 12-04; lib/tools/flags.ts
 * specUpParts): avatarCost = 아바타 비용 words (api #1315, SPEC_UP_AVATAR_COST), avatarScore = the avatar score line
 * (api #1319, SPEC_UP_AVATAR_SCORE), supportCoreCost = the supporter core gem swap's drop rule (api #1321,
 * SPEC_UP_SUPPORT_CORE_COST). Off, each reads its rows exactly as before the pair. Its own small file: the character
 * page's tab context reads it without the spec-up model.
 */
export type SpecUpParts = { avatarCost: boolean; avatarScore: boolean; supportCoreCost: boolean };
export const NO_SPEC_UP_PARTS: SpecUpParts = { avatarCost: false, avatarScore: false, supportCoreCost: false };
