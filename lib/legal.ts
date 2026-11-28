// Values on the privacy policy and contact pages that the operators decide
// (PM 총괄, vault "30 PM/개인정보 처리방침 초안"). One place to change them.

export const CONTACT_EMAIL = "contact@loakraken.gg";
export const PRIVACY_EMAIL = "privacy@loakraken.gg";
/** Law art. 30: the officer's name *or* the handling department and contact. */
export const PRIVACY_OFFICER = "LOAKraken 운영팀";
export const INQUIRY_RETENTION = "처리 완료 후 1년";
/** Removal and deletion requests are handled within this many days. */
export const REQUEST_DAYS = 7;

/**
 * Still to be confirmed before launch (null shows "확정 후 기재"):
 * - EFFECTIVE_DATE: the public launch day (PM 총괄 announces it)
 */
export const EFFECTIVE_DATE: string | null = null;
/** PM 총괄 11-29 03:5x, from 배포·운영's hosting facts (11-28): server, DB and cache stored in Seoul. */
export const AWS_TRANSFER: string | null = "없음 (서버·데이터베이스·캐시는 대한민국 서울 리전에 저장)";
/** Traffic-limit IP hash (backend ClientLimiter): 1-minute window + 1s TTL (PM-백엔드 11:07). */
export const RATE_LIMIT_IP_RETENTION: string | null = "61초";

export const PENDING_TEXT = "확정 후 기재";
export const OFFICIAL_API_URL = "https://developer-lostark.game.onstove.com";
