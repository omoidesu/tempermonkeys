// ==UserScript==
// @name         dlsite社团屏蔽
// @version      1.0.1
// @description  屏蔽黑名单社团
// @author       0moi
// @match        https://www.dlsite.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// ==/UserScript==
/* jshint esversion: 9 */
(function () {
    const emojis = [
        'https://em-content.zobj.net/source/google/439/pile-of-poo_1f4a9.png', // 💩
        'https://em-content.zobj.net/source/google/439/nauseated-face_1f922.png', // 🤢
        'https://em-content.zobj.net/source/google/439/face-vomiting_1f92e.png', // 🤮
        'https://em-content.zobj.net/source/google/439/thumbs-down_1f44e.png', // 👎
        'https://em-content.zobj.net/source/google/439/prohibited_1f6ab.png', // 🚫
        'https://em-content.zobj.net/source/google/439/angry-face_1f620.png', // 😠
        'https://em-content.zobj.net/source/google/439/pouting-face_1f621.png', // 😡
        'https://em-content.zobj.net/source/google/439/man-gesturing-no_1f645-200d-2642-fe0f.png', // 🙅‍♂️
        'https://em-content.zobj.net/source/google/439/woman-gesturing-no_1f645-200d-2640-fe0f.png', // 🙅‍♀️
        'https://em-content.zobj.net/source/google/439/no-entry_26d4.png', // ⛔
    ]

    let shit = GM_getValue('shit', [])
    let removeFlag = GM_getValue('switch', false)
    console.log("shit!!!", shit)

    GM_addStyle(`
        #floatingBtn {
        position: fixed;
        bottom: 40px;
        right: 40px;
        width: 60px;
        height: 60px;
        border-radius: 50%;
        background: linear-gradient(135deg, #6a8dff, #9f6aff);
        box-shadow: 0 4px 12px rgba(0,0,0,0.25);
        color: #fff;
        display: flex;
        justify-content: center;
        align-items: center;
        font-size: 30px;
        cursor: pointer;
        z-index: 999999;
        transition: transform .2s ease;
        }
        #floatingBtn:hover {
        transform: scale(1.1);
        }
        
        
        #advPanel {
        position: fixed;
        top: 50%; left: 50%;
        transform: translate(-50%, -50%);
        width: 380px;
        background: #ffffff;
        border-radius: 12px;
        box-shadow: 0 8px 25px rgba(0,0,0,0.25);
        padding: 20px;
        z-index: 999999;
        display: none;
        font-family: sans-serif;
        animation: fadeIn .25s ease;
        }
        
        
        @keyframes fadeIn {
        from { opacity: 0; transform: translate(-50%, -48%);}
        to { opacity: 1; transform: translate(-50%, -50%);}
        }
        
        
        #advPanel h2 {
        margin: 0 0 10px 0;
        font-size: 20px;
        color: #444;
        }
        
        
        #keywordInput {
        width: 100%; padding: 8px;
        border: 1px solid #ccc;
        border-radius: 8px;
        margin-top: 10px;
        }
        
        
        button.kwButton {
        padding: 8px;
        background: #6a8dff;
        border: none;
        color: #fff;
        border-radius: 8px;
        cursor: pointer;
        font-size: 14px;
        }
        button.kwButton:hover {
        background: #587aff;
        }
        #addKeyword:hover {
        background: #587aff;
        }
        
        
        #kwList {
        margin-top: 15px;
        background: #f7f7f7;
        border-radius: 8px;
        max-height: 150px;
        overflow-y: auto;
        padding: 8px;`);

    // 高级设置面板
    const panel = document.createElement("div");
    panel.id = "advPanel";
    panel.innerHTML = `
        <h2>社团屏蔽设置</h2>
        <div style="display:flex; gap:8px;">
        <input id="keywordInput" placeholder="输入社团..." style="flex:1;">
        <button id="addKeyword" class="kwButton">添加</button>
        </div>
        <button id="clearAll" class="kwButton" style="margin-top:10px; width:100%;">清空全部社团</button>
        <div id="kwList"></div>
        <button id="closePanel" class="kwButton" style="margin-top:15px; width:100%; background:#bbb;">关闭</button>`;
    document.body.appendChild(panel);

    // 渲染列表
    function renderList() {
        const box = document.getElementById("kwList");
        box.innerHTML = "";


        shit.forEach((kw, idx) => {
            const row = document.createElement("div");
            row.style.display = "flex";
            row.style.justifyContent = "space-between";
            row.style.alignItems = "center";
            row.style.padding = "6px 8px";
            row.style.background = "#efefef";
            row.style.borderRadius = "6px";
            row.style.marginBottom = "6px";


            const text = document.createElement("span");
            text.textContent = kw;
            row.appendChild(text);


            const del = document.createElement("button");
            del.textContent = "删除";
            del.style.background = "#ff6f6f";
            del.style.color = "white";
            del.style.border = "none";
            del.style.borderRadius = "4px";
            del.style.padding = "4px 8px";
            del.style.cursor = "pointer";
            del.onclick = () => {
                if (confirm(`删除社团：${kw}？`)) {
                    shit.splice(idx, 1);
                    GM_setValue("shit", shit);
                    renderList();
                }
            };


            row.appendChild(del);
            box.appendChild(row);
        });
    }
    renderList()

    // 浮动按钮
    const float = document.createElement("div");
    float.id = "floatingBtn";
    float.innerHTML = "⚙";

    // 打开面板
    float.onclick = () => {
        panel.style.display = "block";
    };

    // 关闭面板
    document.getElementById("closePanel").onclick = () => {
        panel.style.display = "none";
    };

    // 添加社团
    document.getElementById("addKeyword").onclick = () => {
        const kw = document.getElementById("keywordInput").value.trim();
        if (!kw) return alert("请输入社团");
        if (!shit.includes(kw)) {
            shit.push(kw);
            GM_setValue("shit", shit);
            renderList();
        }
        document.getElementById("keywordInput").value = "";
    };

    document.getElementById("clearAll").onclick = () => {
        if (!confirm("确定清空全部社团？")) return;
        shit = [];
        GM_setValue("shit", shit);
        renderList();
    };

    window.document.body.onload = main();

    async function main() {
        let
            link = window.location.href,
            match_list = [
                "/fsr",
                "/genres/works",
            ];
        await wait_tab();
        if (match_list.some(key => link.includes(key))) {
            document.body.appendChild(float);
            waitHTML(".display_normal,.display_block", () => searchHandler());
        }
    }

    function wait_tab() {
        return new Promise(resolve => {
            if (document.visibilityState === "visible") return resolve();
            console.log("tab in background, script paused");
            document.addEventListener("visibilitychange", () => {
                if (document.visibilityState === "visible") {
                    console.log("script unpaused");
                    return resolve();
                }
            });
        });
    }

    function waitHTML(css_selector, run) {
        let id = setInterval(() => {
            if (document.querySelectorAll(css_selector).length) {
                clearInterval(id);
                run();
                console.log(`found [${css_selector}]`);
            } else {
                console.log(`[${css_selector}] not found`);
            }
        }, 1000);
    }

    function searchHandler() {
        let display_list = document.querySelector(".display_normal.on"),
            display_grid = document.querySelector(".display_block.on");
        console.log(`[${searchHandler.name}] display_list:${Boolean(display_list)}, display_grid:${Boolean(display_grid)}`);
        setRefreshPage();
        if (display_list) {
            alert('本脚本暂不支持列表形式展示')
        } else if (display_grid) {
            gridHandler();
        }

        function setRefreshPage() {
            document.querySelectorAll(".display_normal,.display_block")
                .forEach(ele => ele.addEventListener("click", () => {
                    let href_o = document.location.href,
                        timer_id = setInterval(() => {
                            let href_new = document.location.href;
                            if (href_new !== href_o) {
                                clearInterval(timer_id);
                                document.location.reload();
                            }
                        }, 500);
                }));
        }
    }

    function gridHandler() {
        console.time(gridHandler.name);
        let list = document.querySelectorAll(".search_result_img_box_inner");
        if (!list) {
            console.log("list not found");
        } else {
            list.forEach(box => {
                const maker = box.querySelector(".maker_name a");
                if (!maker) return;
                const circle_id = maker.href.split('/').pop().replace(".html", "");
                const circle_text = maker.textContent.trim();

                if (shit.includes(circle_id) || shit.includes(circle_text)) {
                    if (removeFlag) {
                        box.style.display = "none";
                    } else {
                        const image = box.querySelector(".search_img.work_thumb a img");
                        if (image) image.src = emojis[Math.floor(Math.random() * emojis.length)];
                    }
                }
            })
        }
    }
})();

