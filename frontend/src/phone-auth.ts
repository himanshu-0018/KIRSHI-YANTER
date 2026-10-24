/** Small helpers shared by the phone login screens.
 *
 *  Country code is fixed to +91, so the screens only collect the 10-digit
 *  national number and this module turns it into E.164 for the API. */

export const toE164 = (tenDigits: string) => `+91${tenDigits.replace(/\D/g, "").slice(-10)}`;

export const isValidIndianMobile = (tenDigits: string) => /^[6-9]\d{9}$/.test(tenDigits.replace(/\D/g, ''));
