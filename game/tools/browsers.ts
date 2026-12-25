// Launches the three browsers the game supports.
import { chromium, firefox, webkit, type Browser, type BrowserType } from 'playwright';
import { existsSync } from 'node:fs';

export type BrowserName = 'chromium' | 'firefox' | 'webkit';
export const ALL: BrowserName[] = ['chromium', 'firefox', 'webkit'];
const types: Record<BrowserName, BrowserType> = { chromium, firefox, webkit };

export async function launch(name: BrowserName): Promise<Browser> {
  if (name === 'chromium' && existsSync('/opt/pw-browsers/chromium')) {
    try {
      return await chromium.launch();
    } catch {
      return await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
    }
  }
  return types[name].launch();
}
