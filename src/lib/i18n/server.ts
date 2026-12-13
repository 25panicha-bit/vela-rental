import 'server-only';
import {cookies} from 'next/headers';
import {LANG_COOKIE, type Lang} from './labels';

export async function getLang(): Promise<Lang> {
  return (await cookies()).get(LANG_COOKIE)?.value === 'en' ? 'en' : 'th';
}
