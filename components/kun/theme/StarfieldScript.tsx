import {
  DEFAULT_KUN_STARFIELD_MODE,
  KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS,
  KUN_STARFIELD_COOKIE_PATH,
  KUN_STARFIELD_COOKIE_SAME_SITE,
  KUN_STARFIELD_MODES,
  KUN_STARFIELD_STORAGE_KEY
} from '~/constants/starfield'

interface StarfieldScriptProps {
  nonce?: string
}

/**
 * Runs in <head> before the page paints. Picks the starfield mode from
 * localStorage, then the cookie, then the server-rendered attribute, then the
 * default, writes it to <html data-kun-starfield>, and writes it back to
 * storage and cookie so later server renders see the same choice.
 */
export const starfieldScript = `(() => {
  const storageKey = ${JSON.stringify(KUN_STARFIELD_STORAGE_KEY)};
  const defaultMode = ${JSON.stringify(DEFAULT_KUN_STARFIELD_MODE)};
  const modes = ${JSON.stringify(KUN_STARFIELD_MODES)};
  const cookieMaxAge = ${JSON.stringify(KUN_STARFIELD_COOKIE_MAX_AGE_SECONDS)};
  const cookiePath = ${JSON.stringify(KUN_STARFIELD_COOKIE_PATH)};
  const cookieSameSite = ${JSON.stringify(KUN_STARFIELD_COOKIE_SAME_SITE)};
  const isMode = (mode) => modes.includes(mode);
  const readCookieMode = () => {
    try {
      const prefix = storageKey + '=';
      const cookie = document.cookie
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith(prefix));

      if (!cookie) {
        return undefined;
      }

      const value = decodeURIComponent(cookie.slice(prefix.length));
      return isMode(value) ? value : undefined;
    } catch (_) {
      return undefined;
    }
  };
  const readStorageMode = () => {
    try {
      const storedMode = localStorage.getItem(storageKey);
      return isMode(storedMode) ? storedMode : undefined;
    } catch (_) {
      return undefined;
    }
  };
  const writeCookieMode = (mode) => {
    try {
      const secure = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie =
        storageKey +
        '=' +
        encodeURIComponent(mode) +
        '; Path=' +
        cookiePath +
        '; Max-Age=' +
        cookieMaxAge +
        '; SameSite=' +
        cookieSameSite +
        secure;
    } catch (_) {}
  };

  try {
    const root = document.documentElement;
    const serverMode = root.dataset.kunStarfield;
    const storageMode = readStorageMode();
    const cookieMode = readCookieMode();
    const nextMode =
      storageMode ||
      cookieMode ||
      (isMode(serverMode) ? serverMode : undefined) ||
      defaultMode;

    root.dataset.kunStarfield = nextMode;
    root.dataset.kunStarfieldSource = 'client';

    if (storageMode !== nextMode) {
      try {
        localStorage.setItem(storageKey, nextMode);
      } catch (_) {}
    }
    if (cookieMode !== nextMode) {
      writeCookieMode(nextMode);
    }
  } catch (_) {}
})();`

export const StarfieldScript = ({ nonce }: StarfieldScriptProps) => {
  return (
    <script
      id="kun-starfield-script"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: starfieldScript }}
    />
  )
}
