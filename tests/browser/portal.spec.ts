import { test,expect,type Page } from '@playwright/test';
import sharp from 'sharp';
const code=process.env.UG_TEST_CODE!,password=process.env.UG_TEST_PASSWORD!;
async function enter(page:Page,value:string){await page.getByLabel('Six-character access code').fill(value);await page.getByRole('button',{name:'Unlock Content'}).click();}
async function login(page:Page){await page.goto('/');await enter(page,'143UNI');await page.getByLabel('Administrator password').fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible();}
test('public portal, keyboard entry, device preferences and a mobile viewport',async({page},info)=>{
  await page.goto('/admin/settings');await expect(page).toHaveURL(/\/$/);await expect(page.getByText('System online')).toBeVisible();
  await expect(page.getByRole('heading',{name:'UniGate',exact:true})).toBeVisible();await expect(page.getByRole('link',{name:/admin|register/i})).toHaveCount(0);
  await page.screenshot({path:info.outputPath('portal-desktop.png'),animations:'disabled'});
  const input=page.getByLabel('Six-character access code');await input.fill('a!b#3');await expect(input).toHaveValue('AB3');await input.press('ArrowLeft');await input.press('Backspace');await expect(input).toHaveValue('A3');
  await input.press('Enter');await expect(page.getByRole('alert')).toHaveText(/six characters/i);
  await page.getByRole('button',{name:'Display settings'}).click();await page.getByLabel('Rendering quality').selectOption('Lightweight');await page.getByRole('button',{name:'Close dialog'}).click();
  await expect(page.locator('.gate-panel')).toHaveAttribute('data-glass','lightweight');await page.getByRole('button',{name:'Switch theme'}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:390,height:844});await page.screenshot({path:info.outputPath('portal-mobile-light.png'),animations:'disabled'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('tab-scoped protected viewer, rich syntax and explicit locking',async({page,context})=>{
  await page.goto('/');await enter(page,code.toLowerCase());await expect(page.getByRole('heading',{name:'Browser field notes'})).toBeVisible();
  await expect(page.locator('aside.note')).toContainText('controlled callout');await expect(page.getByRole('table')).toContainText('Crystal');
  await expect(page.locator('.katex')).toBeVisible();await expect(page.getByRole('link',{name:/Resources/})).toHaveAttribute('href','https://example.com');
  await expect(page.getByAltText('Rendered Mermaid diagram')).toBeVisible({timeout:20000});
  await page.reload();await expect(page.getByRole('heading',{name:'Browser field notes'})).toBeVisible();
  const fresh=await context.newPage();await fresh.goto('/view');await expect(fresh.getByRole('heading',{name:'Access ended'})).toBeVisible();await fresh.close();
  await page.getByRole('button',{name:'Lock & return'}).click();await expect(page).toHaveURL(/\/$/);expect(await page.evaluate(()=>sessionStorage.getItem('ug.grant'))).toBeNull();
});
test('HTML page entry loads a sandboxed full-screen document on demand',async({page})=>{
  await page.goto('/');await enter(page,process.env.UG_TEST_HTML_CODE!);
  await expect(page.getByRole('heading',{name:'HTML field notes'})).toBeVisible();
  await expect(page.getByText('A sandboxed HTML document')).toBeVisible();
  await expect(page.locator('.document iframe.html-frame')).toHaveCount(0);
  await page.getByRole('button',{name:'Load page'}).click();
  const stage=page.locator('.html-stage');
  await expect(stage).toBeVisible();
  const frame=page.frameLocator('.html-stage iframe.html-stage-frame');
  await expect(frame.getByRole('heading',{name:'Inside the sandbox'})).toBeVisible();
  await expect(frame.locator('body')).toHaveAttribute('data-runtime','yes');
  expect(await frame.locator('h1').evaluate(el=>getComputedStyle(el).color)).toBe('rgb(18, 52, 86)');
  await page.getByRole('button',{name:'Exit page'}).click();
  await expect(stage).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Load page'})).toBeVisible();
});
test('optical checkerboard and conservative browser fallbacks',async({page,browserName},info)=>{
  await page.goto('/');await page.getByText('System online').waitFor();
  await page.getByRole('button',{name:'Display settings'}).click();await page.getByLabel('Rendering quality').selectOption('Ultra Liquid Glass');await page.getByRole('button',{name:'Close dialog'}).click();
  const panel=page.locator('.gate-panel');
  if(browserName!=='chromium'){await expect(panel).toHaveAttribute('data-glass','balanced');await expect(panel.locator('feDisplacementMap')).toHaveCount(0);return;}
  await expect(panel).toHaveAttribute('data-glass','optical');
  await page.addStyleTag({content:'.scene-art{background:repeating-conic-gradient(white 0% 25%,#121212 0% 50%) 0 0/24px 24px!important}.gate-panel{background:transparent!important}.gate-panel>.glass-optics{background:transparent!important}.scene-grain,.scene-overlay{display:none}'});
  const optical=await panel.screenshot({path:info.outputPath('checkerboard-optical.png')});
  await panel.locator(':scope > svg feDisplacementMap').evaluate(el=>el.setAttribute('scale','0'));
  await page.waitForTimeout(120);
  const flat=await panel.screenshot({path:info.outputPath('checkerboard-neutral.png')});
  const a=await sharp(optical).removeAlpha().raw().toBuffer({resolveWithObject:true}),b=await sharp(flat).removeAlpha().raw().toBuffer();
  let changed=0;
  for(let y=40;y<a.info.height-40;y++)for(let x=2;x<14;x++)if(Math.abs(a.data[(y*a.info.width+x)*3]-b[(y*a.info.width+x)*3])>24)changed++;
  expect(changed,'A non-zero displacement scale must actually shift checkerboard pixels at the bezel').toBeGreaterThan(100);
  expect(await panel.locator('h1').evaluate(e=>getComputedStyle(e).filter)).toBe('none');
  await page.setViewportSize({width:380,height:780});await expect.poll(async()=>Number(await panel.locator(':scope > svg feImage').first().getAttribute('width'))).toBeLessThan(380);
  await page.getByRole('button',{name:'Display settings'}).click();await page.getByLabel('Rendering quality').selectOption('Disabled');await page.getByRole('button',{name:'Close dialog'}).click();
  await expect(panel.locator('feDisplacementMap')).toHaveCount(0);
});
test('administrator editing, private previews and workspace navigation',async({page,browserName},info)=>{
  await login(page);await page.getByRole('link',{name:'Pages',exact:true}).click();await page.getByRole('button',{name:'New page'}).click();
  await page.getByLabel('Page title').fill(`Studio ${browserName}`);await page.getByRole('button',{name:'Create draft'}).click();
  const source=page.getByLabel('Markdown source');await source.fill('## Working notes\n\nEditable text.');
  await expect(page.locator('.preview-pane h2')).toHaveText('Working notes');await expect(page.getByText('Saved',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Draft checkpoint saved.'})).toBeVisible();
  await page.screenshot({path:info.outputPath('studio-editor.png'),animations:'disabled'});
  await page.getByRole('group',{name:'Document format'}).getByRole('button',{name:'HTML'}).click();
  await page.getByLabel('HTML source').fill('<h1>Sandboxed preview</h1><script>document.body.dataset.ready="yes"</script>');
  await expect(page.locator('.save-status')).toHaveText('Saved');
  const htmlPreview=page.frameLocator('.preview-pane iframe.html-frame');
  await expect(htmlPreview.getByRole('heading',{name:'Sandboxed preview'})).toBeVisible();
  await expect(htmlPreview.locator('body')).toHaveAttribute('data-ready','yes');
  await page.getByRole('link',{name:'Appearance',exact:true}).click();await page.getByLabel('Test scene').selectOption('Checkerboard');await expect(page.locator('.sample-panel')).toBeVisible();
  await page.getByLabel('Component',{exact:true}).selectOption('Toggle switch');await page.getByRole('switch',{name:'Sample switch'}).uncheck();
  await expect(page.getByRole('switch',{name:'Sample switch'})).not.toBeChecked();
  await page.getByRole('button',{name:'Sign Out',exact:true}).click();await page.getByRole('button',{name:'Confirm',exact:true}).click();await expect(page).toHaveURL(/\/$/);
});
