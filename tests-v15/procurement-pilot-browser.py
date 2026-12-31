"""Local visual smoke test: python3 tests-v15/procurement-pilot-browser.py [base-url]."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8898/'
ARTIFACTS = Path(__file__).resolve().parents[1] / 'artifacts'
ARTIFACTS.mkdir(exist_ok=True)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for width, height in [(320, 720), (375, 812), (390, 844), (1440, 900)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, service_workers='block')
        for route in ['procurementTaxonomy', 'procurementBudget', 'procurementCart']:
            page.goto(f'{BASE}?view=menu&qa=procurement-pilot#merchant/{route}', wait_until='domcontentloaded')
            expect(page).to_have_title('嘉恩咖啡 · v1.1.10')
            root = page.locator('.mp-workspace')
            expect(root).to_have_count(1)
            assert not root.evaluate('(element) => element.scrollWidth > element.clientWidth + 1'), (width, route)
            if route == 'procurementTaxonomy':
                expect(page.locator('.mp-taxonomy-list article')).to_have_count(59)
                page.locator('[data-mp="taxonomy-category"][data-id="CAT-007"]').click()
                assert 0 < page.locator('.mp-taxonomy-list article').count() < 59
        if width in (320, 1440):
            page.goto(f'{BASE}?view=menu&qa=procurement-pilot#merchant/procurementBudget', wait_until='domcontentloaded')
            page.locator('[data-mp="apply-budget"]').click()
            page.goto(f'{BASE}?view=menu&qa=procurement-pilot#merchant/procurementCart', wait_until='domcontentloaded')
            assert not page.locator('.mp-workspace').evaluate('(element) => element.scrollWidth > element.clientWidth + 1')
            page.screenshot(path=str(ARTIFACTS / f'procurement-cart-{width}.png'))
            page.locator('[data-mp-form="mock-order"] button').click()
            expect(page.locator('.mp-order-card')).to_have_count(2)
            for _ in range(3):
                page.locator('[data-mp="advance-order"]').click()
            page.locator('[data-mp="receive-order"]').click()
            form = page.locator('[data-mp-form="receive"][data-id="cup"]')
            form.locator('[name="quantity"]').fill('1')
            form.locator('button').click()
            assert '部分收貨' in page.locator('.mp-workspace').inner_text()
            page.screenshot(path=str(ARTIFACTS / f'procurement-receiving-{width}.png'))
        page.close()
    browser.close()
print('PASS: 320/375/390/1440 widths; taxonomy, budget, cart, mock order and partial receipt')
