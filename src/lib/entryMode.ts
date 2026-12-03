/** A bounded public entry, never a flag that changes production authorization. */
export const isPublicDemoPath = (pathname: string) => /^\/demo(?:\/|$)/.test(pathname);
