"""Run on a local Lucid service. Requires Python Playwright and Chromium."""
import os, json, time
from pathlib import Path
from playwright.sync_api import sync_playwright
base=os.getenv("BASE_URL","http://127.0.0.1:3000")
out=Path("evidence/browser");out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    chromium=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,args=["--no-sandbox"])
    records=[]
    for j,channel in enumerate(["silent","iris","echo"]):
        name=f"browser-{int(time.time())}-{j}"
        ctx={role:chromium.new_context(viewport={"width":390 if role=="iris" else 1366,"height":844 if role=="iris" else 900}) for role in ("keeper","iris","echo")}
        pages={role:c.new_page() for role,c in ctx.items()}
        for role,page in pages.items():
            page.goto(base)
            page.get_by_label("Seat").select_option(role)
            page.get_by_label("Passphrase").fill(role+"-local")
            page.get_by_label("Dive",exact=True).fill(name)
            page.get_by_role("button",name="Enter theatre").click()
            page.get_by_text("LUCID / "+name+" / "+role).wait_for(timeout=10000)
        k=pages["keeper"]
        k.get_by_label("World").select_option("D")
        k.get_by_label("Signal source").select_option(channel)
        k.get_by_role("button",name="Open dive").click()
        k.get_by_text("Dreaming",exact=False).first.wait_for(timeout=10000)
        if j==1:k.screenshot(path=str(out/"opened.png"),full_page=True)
        for beat,(i,e) in enumerate([(0,0),(1,0),(0,1)],1):
            for role,bit in [("iris",i),("echo",e)]:
                page=pages[role]
                page.get_by_role("button",name="Refresh").click()
                page.get_by_role("heading",name=f"Beat {beat}",exact=True).wait_for(timeout=15000)
                page.get_by_role("button",name=f"Choose {bit}").click()
                if role=="iris":
                    page.get_by_text("Choice sealed",exact=True).wait_for(timeout=10000)
                    if j==1 and beat==1:page.screenshot(path=str(out/"iris-sealed-mobile.png"),full_page=True)
            if j==1 and beat==1:
                k.get_by_role("button",name="Refresh").click()
                k.get_by_text("Beat 1 /",exact=False).first.wait_for(timeout=5000)
                k.screenshot(path=str(out/"pair.png"),full_page=True)
            if j==1 and beat==2:
                pages["echo"].get_by_role("button",name="Refresh").click()
                pages["echo"].get_by_role("heading",name="Beat 3",exact=True).wait_for(timeout=15000)
                pages["echo"].screenshot(path=str(out/"echo-next-cue.png"),full_page=True)
        k.get_by_role("button",name="Refresh").click()
        k.get_by_role("button",name="Publish memory").wait_for(timeout=15000)
        k.get_by_role("button",name="Publish memory").click()
        for role,page in pages.items():
            page.get_by_role("button",name="Refresh").click()
            page.get_by_text("Published",exact=False).first.wait_for(timeout=15000)
            assert page.get_by_text("World D · 7 points").count()==1
            if j==1:page.screenshot(path=str(out/(role+"-published.png")),full_page=True)
        if j==1:
            k.get_by_role("button",name="Laboratory").click()
            k.get_by_role("button",name="Exact lottery").click()
            k.get_by_text("Guarantee: 15/2").wait_for(timeout=5000)
            k.screenshot(path=str(out/"lottery.png"),full_page=True)
        records.append({"dive":name,"channel":channel,"threeIndependentContexts":True,"published":True,"points":7})
        for c in ctx.values():c.close()
    chromium.close()
    (out/"journeys.json").write_text(json.dumps(records,indent=2))
    print(json.dumps(records,indent=2))
