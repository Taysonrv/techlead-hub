"""Conferência local do painel com a referência interna de dezembro de 2026."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
import os
import sys

ROOT = Path(__file__).resolve().parents[1]
TOTALS = [203, 198, 67, 401, 203, 203, 198, 173, 169, 403, 122]


def check_filters(page, container):
    for trigger in container.locator(".si-multi").all():
        trigger.click()
        menu = page.locator(".si-options")
        expect(menu).to_be_visible()
        box, anchor = menu.bounding_box(), trigger.bounding_box()
        assert box["y"] >= anchor["y"] + anchor["height"] or box["y"] + box["height"] <= anchor["y"]
        page.keyboard.press("Escape")
        expect(menu).to_have_count(0)


def check(page):
    expand = page.locator(".si-expand")
    zoom = page.locator(".si-zoom")
    count = zoom.locator("[data-rows]")
    expect(expand).to_have_count(11, timeout=30000)
    check_filters(page, page)
    checks = 0
    for i, total in enumerate(TOTALS):
        expand.nth(i).click()
        expect(count).to_have_attribute("data-rows", str(total))
        n = zoom.evaluate(r"""async root => {
          const get = selector => root.querySelector(selector)
          const click = async e => {
            e.dispatchEvent(new MouseEvent('click',{bubbles:true}))
            await new Promise(resolve => setTimeout(resolve,0))
          }
          const check = expected => {
            const actual = +get('[data-rows]').dataset.rows
            const table = get('table')
            if (actual !== expected || +table.getAttribute('aria-rowcount') !== expected + 1 ||
                !!table.querySelector('[aria-rowindex="2"]') !== !!expected)
                throw Error(get('h3').innerText + ' esperado ' + expected + ' obtido ' + actual)
          }
          const original = +get('[data-rows]').dataset.rows
          const elements = root.querySelectorAll('[data-count]')
          if (!elements.length) throw Error("Quadro sem valores")
          let i = 0
          for (const el of elements) {
            const expected = +el.dataset.count
            const label = el.textContent.trim()
            if (!get('.si-ef') && /^\d+$/.test(label) && +label !== expected)
              throw Error('Contagem divergente em ' + label)
            await click(el)
            check(expected)
            if(el.getAttribute('aria-pressed') !== 'true') throw Error('Sem destaque em ' + label)
            await click(i++ % 2 ? el : get('.si-detail .si-clear'))
            check(original)
          }
          return i
        }""")
        checks += n
        print(i + 1, total, n)
        if i == 7:
            check_filters(page, zoom)
            zoom.locator(".si-values button").last.click()
            expect(count).to_have_attribute("data-rows", "19")
            expect(zoom.locator("tbody tr[aria-rowindex] td:nth-child(3)").first).to_have_text("Fora do prazo")
            zoom.get_by_label("Pesquisar na lista").fill("coap")
            expect(count).to_have_attribute("data-rows", "6")
            initial_height = zoom.locator(".si-scroll").bounding_box()["height"]
            zoom.get_by_label("Ampliar lista").click()
            expect(zoom.locator(".si-deep")).to_be_hidden()
            assert zoom.locator(".si-scroll").bounding_box()["height"] > initial_height
            expect(count).to_have_attribute("data-rows", "6")
            zoom.get_by_label("Mostrar gráficos").click()
            expect(zoom.locator(".si-deep")).to_be_visible()
            expect(count).to_have_attribute("data-rows", "6")
            with page.expect_download() as download:
                zoom.locator(".si-download").click()
            assert download.value.suggested_filename.endswith(".xls")
            zoom.get_by_label("Próximo quadro").click()
            expect(count).to_have_attribute("data-rows", "169")
            zoom.get_by_label("Quadro anterior").click()
            expect(count).to_have_attribute("data-rows", "173")
        page.keyboard.press("Escape")
        expect(zoom).to_have_count(0)
    print("Seleções verificadas", checks)
    for width, height in [(1920, 1080), (390, 844), (1366, 768)]:
        page.set_viewport_size({"width": width, "height": height})
        for i in range(len(TOTALS)):
            expand.nth(i).click()
            expect(count).to_have_attribute("data-rows", str(TOTALS[i]))
            sizes = zoom.evaluate("""el => {
              const list = el.querySelector('.si-scroll')
              const dims = el.querySelectorAll('.si-break.compact[data-field="responsavel"] .si-bar')
              return [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight,
                      list.clientHeight, Math.max(0, ...Array.from(dims, d => d.clientHeight))]
            }""")
            assert sizes[0] <= 1 and sizes[2] > 80 and sizes[3] < 30, (width, i, sizes)
            if width >= 900 and i != 2:
                assert sizes[1] <= 1, (width, i, sizes)
            zoom.locator(".si-close").click()
            expect(zoom).to_have_count(0)
        print("Dimensões verificadas", width, height)
    page.locator(".si-toolbar select").first.select_option("ano")
    expand.nth(3).click()
    rows = int(count.get_attribute("data-rows"))
    assert rows > 4000, rows
    zoom.locator(".si-scroll").evaluate("el => el.scrollTop = el.scrollHeight")
    expect(zoom.locator(f'[aria-rowindex="{rows+1}"]')).to_be_visible()
    for order in ["ascending", "descending"]:
        zoom.locator("th button").first.click()
        expect(zoom.locator("th").first).to_have_attribute("aria-sort", order)
    print("Movimentos no ano", rows)
    zoom.locator(".si-multi").first.click()
    page.get_by_role("menuitem", name="COAP").click()
    page.keyboard.press("Escape")
    zoom.locator(".si-close").click()
    expect(zoom).to_have_count(0)
    expect(page.locator(".si-multi").first).to_contain_text("COAP")
    page.locator(".si-clear").first.click()
    expect(page.locator(".si-toolbar select").first).to_have_value("ano")


if __name__ == "__main__":
    reference = Path(sys.argv[1]).resolve()
    target = Path(sys.argv[2]).resolve()
    if target.exists() or ROOT.parent in target.parents:
        raise ValueError("Escolha um arquivo novo fora do repositório")
    with sync_playwright() as pw, TemporaryDirectory(dir=ROOT) as tmp:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        ref = browser.new_page()
        ref.route("http*://**/*", lambda r: r.abort())
        ref.goto((reference / "index.html").as_uri())
        target.write_text(ref.evaluate((ROOT / "scripts/indicator-reference.js").read_text("utf8").strip().removesuffix(";")), "utf8")
        ref.close()
        # O Vite transforma a página efêmera e carrega o componente real sem login ou API externa.
        entry = Path(tmp) / "index.html"
        entry.write_text("""<div id="root"></div><script type="module">
        import React from 'react'
        import {createRoot} from 'react-dom/client'
        import Indicators from '/src/pages/indicators/index.tsx'
        import '/src/index.css'
        createRoot(document.getElementById('root')).render(React.createElement(Indicators))
        </script>""", "utf8")
        page = browser.new_page(viewport={"width": 1366, "height": 768})
        page.route("**/api/support-indicators", lambda r: r.fulfill(path=target, content_type="application/json"))
        page.goto("http://127.0.0.1:" + os.getenv("VITE_PORT", "5173") + "/" + entry.relative_to(ROOT).as_posix())
        check(page)
        browser.close()
