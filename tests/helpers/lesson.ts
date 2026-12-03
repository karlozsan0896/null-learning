import type {Page} from '@playwright/test';
// Persistence/engine regression tests explicitly enter practice; dedicated methodology
// tests verify that a fresh lesson opens on theory instead.
export async function practice(page:Page){await page.getByRole('navigation',{name:'Этапы урока'}).getByRole('button',{name:'4. Направляемая практика',exact:true}).click();}
