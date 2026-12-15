// ==UserScript==
// @name            Списки постов
// @namespace       Violentmonkey Scripts
// @description     Cписки постов для выгрузки в файл
// @author          jeka
// @version         0.2.1
// @match           https://ok.ru/*
// @match           https://vk.ru/*
// @updateURL       https://raw.githubusercontent.com/jekaPal4/v-scripts/main/topics-lists.user.js
// @downloadURL     https://raw.githubusercontent.com/jekaPal4/v-scripts/main/topics-lists.user.js
// @grant           GM_registerMenuCommand
// @grant           GM_unregisterMenuCommand
// @grant           GM_getValue
// @grant           GM_setValue
// @grant           GM_xmlhttpRequest
// @grant           GM_download
// @grant           GM_notification
// @noframes
// ==/UserScript==


(()=>{


    const topicsWaitData = {};

    const topicsLists = JSON.parse(GM_getValue('topicsLists', '{"общий":{}}'));
    let mainContainerElement = null;

    function main(){
        const process = targets[/\/\/vk\.ru/.test(location.href) ? 'vk' : 'od' ]; 
        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'attributes') {
                    if(m.target.getAttribute('aria-expanded') === 'true' || m.target.matches('.feed-action_trigger.__vis,.feed_menu.__vis,[class^=_container_].__vis')){
                        process.initMyItemsMenu(m.target);
                    }

                }
            }

        });

        setTimeout(function mainContainerCheck(){
            if(!mainContainerElement){
                process.setObserver(observer);
            }else if(!mainContainerElement.isConnected){
                observer.disconnect();
                process.setObserver(observer);
            }
            setTimeout(mainContainerCheck, 5e3);
        }, 5e3);
    }
    

    
    function findAndSetMainContaiter(observer, mainContainerFeedSelector){

        mainContainerElement = document.querySelector(mainContainerFeedSelector);


        if(mainContainerElement){
            observer.observe(mainContainerElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['aria-expanded', 'class']
            });
        }
    }

    function isValidMenu(elemMenu, selector){
        return elemMenu && selector && elemMenu.querySelector(selector);
    }

    function getItemMenuTitle(listName, count, isRemove){ 
        return (isRemove ? 'Убрать из списка' : 'В список')+' '+listName + (count ? ' ('+count+')' : '');
    }

    const targets = {
        vk: {
            setObserver(observer){
                findAndSetMainContaiter(observer, '[class*="feedItems"],#page-single-post,#page_wall_posts');
            },

            getTopicInfo(mutTarget){
                const elementPostId = mutTarget.closest('[data-post-id]');  
                const postId = mutTarget ? elementPostId.dataset.postId : null;
                return {tid: postId, url: 'https://vk.ru/wall'+postId};
            },

            initMyItemsMenu(mutTarget){
                const menu = document.querySelector('[class*="postMenu"]');


                if(!isValidMenu(menu, '[class*="vkuiIcon--copy"]') || menu.querySelector('[data-list-name][data-tid]'))return;

                const topicInfo = this.getTopicInfo(mutTarget);
                if(!topicInfo.tid)return;


                topicInfo.id = topicInfo.tid;
                topicInfo.tid = 'wall'+topicInfo.tid;


                const elemMenuItem = menu.querySelector('[class*="vkuiIcon--copy"]').closest('div[role="button"]');
                if(!elemMenuItem)return;


                const hrItem = menu.querySelector('[style*="spacing_gap_size"]');

                Object.keys(topicsLists).forEach((listName, index)=>{
                    const elemMenuItemClone = elemMenuItem.cloneNode(true);
                    elemMenuItemClone.setAttribute('data-list-name', listName);
                    elemMenuItemClone.setAttribute('data-tid', topicInfo.tid);
                    elemMenuItemClone.setAttribute('data-url', topicInfo.url);

                    const hasTopic = !!topicsLists[listName][topicInfo.tid];


                    const elemItemTitle = elemMenuItemClone.querySelector('[class*="vkuiTypography__weight"]>span.vkuiTypography__host>span');
                    if(elemItemTitle)elemItemTitle.textContent = getItemMenuTitle(listName, Object.keys(topicsLists[listName]).length, hasTopic);


                    

                    if(hrItem && index===0)elemMenuItem.parentNode.appendChild(hrItem.cloneNode(true));
                    elemMenuItem.parentNode.appendChild(elemMenuItemClone);


                    elemMenuItemClone.addEventListener('click', hasTopic ? topicRemove :topicAdd);


                    if(!hasTopic && topicsWaitData[topicInfo.tid])elemMenuItemClone.setAttribute('disabled', 'true');
                });
            }
        },


        od: {
            setObserver(observer){
                findAndSetMainContaiter(observer, 'body');
            },

            getTopicInfo(mutTarget){
                const res = {tid: null, gid: null, uid: null};

                let elementTopic = mutTarget.closest('.feed-w,[id^="hook_Block_mediatopic_"],.groups_post-w') || document.querySelector('#mtLayer.__active');

                if(elementTopic && elementTopic.matches('[class*="_container_"]')){
                    elementTopic = elementTopic.closest('.feed');
                }

                if(!elementTopic)return res;

                const dataList = [];

                if(elementTopic.matches('[data-l*="topicId"],[data-l*="groupId"]')){
                    dataList.push(stringToObject(elementTopic.dataset.l));
                }

                elementTopic.querySelectorAll('.feed_cnt[data-l],.groups_post[data-l],#MediaTopicLayerBody,.feed[data-seen-params]').forEach(elem=>{
                    if(elem.dataset){
                        if(elem.dataset.seenParams)dataList.push(stringToObject(elem.dataset.seenParams));
                        if(elem.dataset.l)dataList.push(stringToObject(elem.dataset.l));
                        if(elem.dataset.url)dataList.push({url: elem.dataset.url});
                    }
                    
                });

                let elemData = elementTopic.closest('.groups_post[data-l]');
                if(elemData && elemData.dataset)dataList.push(stringToObject(elemData.dataset.l));

                for(const data of dataList){
                    if(!res.tid)res.tid = data.topicId || (data.data ? data.data.mediaTopicId: null);
                    if(!res.gid)res.gid = data.groupId;
                    if(!res.uid)res.uid = data.ownerUserId;
                    if(!res.url)res.url = data.url; 
                    if(res.tid && res.gid && res.uid)break;
                }


                if(!res.gid && !res.uid && res.url){

                    let mathes = res.url.match(/profile\/(\d+)/);
                    if(mathes && mathes.length>1){
                        res.uid = mathes[1];
                    }
                }
                return res;
            },


            initMyItemsMenu(mutTarget){
                const elemShortcut = document.getElementById('hook_Block_ShortcutMenu');
                const menu = elemShortcut.querySelector('ul.u-menu') || mutTarget.parentNode.querySelector('ul.u-menu');
                

                if(!isValidMenu(menu, '[data-module="BookmarkUpdateStatusNotifier"],a[data-l="t,now"],a[data-l="t,my-msg"],a[data-l="t,addBookmark"],a[data-l="t,bookmarks_feed_add_link"],li[data-l*="editTopic"],a[href*="cmd=DeleteRestoreAltGroupTopic"]'))return;
                
                const topicInfo = this.getTopicInfo(mutTarget);
                if(!topicInfo || !topicInfo.tid || (!topicInfo.gid && !topicInfo.uid))return;

                if(!topicInfo.url)topicInfo.url = (topicInfo.gid ? `/group/${topicInfo.gid}/topic/` : `/profile/${topicInfo.uid}/statuses/`)+topicInfo.tid;
                if(!/^https:\/\/ok.ru/.test(topicInfo.url))topicInfo.url = 'https://ok.ru'+topicInfo.url;


                const itemsClearList = menu.querySelectorAll('.myli');
                itemsClearList.forEach(elem=>{
                    elem.removeEventListener('click', topicAdd);
                    elem.removeEventListener('click', topicRemove);
                    elem.remove();
                });


                
                Object.keys(topicsLists).forEach(listName=>{
                    const hasTopic = !!topicsLists[listName][topicInfo.tid];

                    let iconTitle = '<svg class="svg-ic svg-ico_add_circle_16 tico_img" viewBox="0 0 16 16"><path fill-rule="evenodd" clip-rule="evenodd" fill="#999" d="M8 .7A7.3 7.3 0 1 0 8 15.3 7.3 7.3 0 0 0 8 .7zm0 1.6a5.7 5.7 0 1 1 0 11.4A5.7 5.7 0 0 1 8 2.3zm-.8 2.3a.8.8 0 1 1 1.6 0v2.6h2.6a.8.8 0 1 1 0 1.6H8.8v2.6a.8.8 0 1 1-1.6 0V8.8H4.6a.8.8 0 1 1 0-1.6h2.6V4.6z"></path></svg>';
                    if(hasTopic) iconTitle = '<svg class="svg-ic tico_img" viewBox="0 0 16 16"><path fill="#999" d="M5.25 7a1 1 0 0 0 0 2h5.5a1 1 0 1 0 0-2zM0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8m8-6a6 6 0 1 0 0 12A6 6 0 0 0 8 2"/></svg>';
                    iconTitle += getItemMenuTitle(listName, Object.keys(topicsLists[listName]).length, hasTopic);


                    const myLi = document.createElement('LI');
                    myLi.className = "u-menu_li myli";
                    myLi.innerHTML = `<a class="u-menu_a" data-list-name="${listName}" data-tid="${topicInfo.tid}" data-url="${topicInfo.url}"><div class="tico" style="color: var(--color_secondary);">${iconTitle}</div></a>`;
                    menu.appendChild(myLi);


                    const el = menu.querySelector(`a[data-list-name="${listName}"]`);
                    if(!el)return console.error('Не удалось интегрировать меню в пост');
                    el.addEventListener('click', hasTopic ? topicRemove :topicAdd);
                    

                    if(!hasTopic && topicsWaitData[topicInfo.tid])el.setAttribute('disabled', 'true');
                });

            }

        }
    }

    main();

    function saveListsDb(){
        GM_setValue('topicsLists', JSON.stringify(topicsLists));
    }

    
    

    
    


    function switchItemMenu(elem){
        if(!elem || !elem.dataset || !elem.dataset.listName || !elem.isConnected)return;
        const listName = elem.dataset.listName;
        const hasTopic = !!topicsLists[listName][elem.dataset.tid];
        
        function getElemTextNodeByText(node, text){
            let childText;
            for(const child of node.childNodes){
                if(child.nodeType === document.TEXT_NODE && child.nodeValue.search(text) >= 0){
                    return child;
                }else if(child.childNodes && child.childNodes.length>0){
                    childText = getElemTextNodeByText(child, text);
                    if(childText) return childText;
                }
            }
            return null;
        }

        const elementTextTitle = getElemTextNodeByText(elem, listName);
        if(elementTextTitle){
            elem.removeEventListener('click', topicAdd);
            elem.removeEventListener('click', topicRemove);
            
            elementTextTitle.nodeValue = getItemMenuTitle(listName, Object.keys(topicsLists[listName]).length || 0, hasTopic);  
            elem.addEventListener('click', hasTopic ? topicRemove : topicAdd);
        }

        if(!hasTopic && topicsWaitData[elem.dataset.tid])elem.setAttribute('disabled', 'true');      
    }
    

    async function topicAdd(event){
        const elem = event.target.closest('[data-list-name]');
        if(!isElementData(elem))return;

        const listName = elem.dataset.listName;
        const tid = elem.dataset.tid;


        if(!topicsLists[listName] || topicsWaitData[tid])return;
        

        topicsLists[listName][tid] = {};
        let topicData;
        try {
            topicsWaitData[tid] = Date.now();
            switchItemMenu(elem);
            topicData = await getTopicData(elem.dataset.url);
        } catch (error) {
            throw error;
        }finally{
            delete topicsWaitData[tid];
        }
       

        let hasTopic = !!topicsLists[listName][tid];
        if(topicData && hasTopic){
            topicsLists[listName][tid] = topicData;
            saveListsDb();
        }else if(hasTopic){
            delete topicsLists[listName][tid];
            switchItemMenu(elem);
        }
        


    }

    function isElementData(elem){
        if(!elem || !elem.dataset || (!elem.dataset.listName && !elem.dataset.wpsite) || !elem.dataset.tid || !elem.dataset.url){
            GM_notification('Ошибка добавления поста!');
            console.log(elem);
            return;  
        }
        return true;
    }

    async function getTopicData(topicUrl, wpSettings){
        let res;
        const mathes = topicUrl.match(/wall(-*\d+_\d+)/);
        const vkId = (mathes && mathes.length>1) ? mathes[1] : null;
        try{
            if(vkId){
                res = await getTopicByIdFromVk(vkId);
            }else{

                const elemLayerMain = document.querySelector('#mtLayer.__active') ? document.getElementById('mtLayerMain') : null;
                res = elemLayerMain ? odTopicMediaParse(elemLayerMain) : await getTopicByUrl(topicUrl, wpSettings);
            }
        }catch(e){
            console.error('Error:', e);
        }
        
        if(!res || res.media.length<1){
            GM_notification('Ошибка получения поста');
            return null;
        }
        res.url = topicUrl;
        return res;
    }


    function topicRemove(event){
        const elem = event.target.closest('[data-list-name]');
        if(!elem || !elem.dataset || !elem.dataset.listName || !elem.dataset.tid){
            GM_notification('Ошибка удаления поста из списока!');
            return console.log(elem); 
        }

        if(topicsLists[elem.dataset.listName][elem.dataset.tid]){
            delete topicsLists[elem.dataset.listName][elem.dataset.tid];
            saveListsDb();
            switchItemMenu(elem);
        }
        

    }


    function stringToObject(str){
        if(!str)return null;
        try {
            const obj = JSON.parse(str);
            return obj;
        } catch (error) {
            const pairs = str.split(',');
            const obj = {};
            for (let i = 0; i < pairs.length; i += 2) {
                obj[pairs[i]] = pairs[i + 1];
            }
            return obj;
        }
    }

    async function getTopicByUrl(url, wpSettings){
        if(!url)return;
        const content  = await _sender(url);
        const parser = new DOMParser();
        const html = parser.parseFromString(content, "text/html");
        const layerMainElem = html.getElementById('mtLayerMain');
        if(!layerMainElem)return;

        return odTopicMediaParse(layerMainElem);
    }

    async function getTopicByIdFromVk(id){
        if(!id)return;
        const resp = await gmFetchJson(`https://script.google.com/macros/s/AKfycbyR9_NwCP4Y4dZ011EQQafmTuoQ-GFpTN0OsjWWVMVGftbRkrzWjyaz5zuIQH_4dxJlNQ/exec?id=`+id, {
            method: 'GET',
            timeout: 15
        });
       return resp;
    }

    async function _sender(url){
        if(!url)return;
        const urlParse = URL.parse(url);
        const resp = await fetch(url, {"credentials": "same-origin", "referrer": urlParse ? 'https://'+ urlParse.hostname : '', "method": "GET", "mode": "cors"});
        let text = await resp.text();
        return text;
    }

    function gmRequest(options){
        return new Promise((resolve, reject)=>{
            GM_xmlhttpRequest({
                method: options.method || 'GET',
                url: options.url,
                headers: options.headers || {},
                data: options.data,
                responseType: options.responseType,
                timeout: options.timeout,
                onload: resolve,
                onerror: reject,
                ontimeout: ()=>reject(new Error('Request timeout'))
            });
        });
    }
    
    async function gmFetchJson(url, options = {}){
        const response = await gmRequest({
            url,
            method: options.method || 'GET',
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            },
            data: options.body ? JSON.stringify(options.body) : undefined
        });
        
        if (response.status >= 200 && response.status < 300) {
            try {
               return JSON.parse(response.responseText);
            } catch (error) {
                return;
            }
            
        } else {
            throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
    }


    GM_registerMenuCommand(`Редактировать списки`, ()=>{
        const lists = Object.keys(topicsLists);
        
        const tasks = [{taskName:"clear", title:"Очистить"}];
        if(lists.length<5)tasks.push({taskName:"create", title:"Создать"});
        if(lists.length>1)tasks.push({taskName:"remove", title:"Удалить"});

        let msg = 'Номер действия:\n\n'+tasks.map((item, i)=>(i+1)+' - '+item.title).join("\n");
        let item = parseInt(prompt(msg));
        if(!item || item>tasks.length)return;


        switch (tasks[item-1].taskName) {
            case 'clear':
                var selectedItem = lists.length>1 ? parseInt(prompt(getListsAsText(lists))): Number(confirm(`Очистить список "${lists[0]}"?`));
                if(!selectedItem || selectedItem>lists.length)return;
                topicsLists[lists[selectedItem-1]] = {};
                saveListsDb();
                GM_notification(`Список "${lists[selectedItem-1]}" очищен.`);
                break;
            case 'create':
                let warnMsg = '';
                while(1){
                    var listName = prompt(warnMsg+'Название нового списка:').trim();
                    if(listName == '' || topicsLists[listName]) return;
                    if(/[<>:"/\\|?*\x00-\x1F]/.test(listName) || /["\\\x00-\x1F]/.test(listName) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i.test(listName)){
                        if(!warnMsg)warnMsg = 'Присутствуют недопустимые символы!\n';
                        continue;
                    }
                    topicsLists[listName] = {};
                    initBtnSaveList(listName);
                    saveListsDb();
                    GM_notification(`Список "${listName}" создан.`);
                    break;
                }
                break;
            case 'remove':
                var selectedItem = parseInt(prompt(getListsAsText(lists)));
                if(!selectedItem || selectedItem>lists.length)return;
                var listName = lists[selectedItem-1];
                delete topicsLists[listName];
                saveListsDb();
                GM_unregisterMenuCommand(listName);
                GM_notification(`Список "${listName}" удалён.`);
                break;
            default:
                break;
        }

        
    }, {
        title:"Очистить, создать, удалить список",
        icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAA7klEQVQ4T5WTDRHCMAxGmQMcMAcgARwgYThAwiTgYHMAEoYCkIADkMD3es0uV7pu9C7Xn+V7TdKsWv0/akk2sjvSyumPWm8zPByHeN5o7uKas4MBEPfRPgkER8zEJ61vsrcHtNqsZeeJjLyYi9hfZLVFAIBhs+fkxKRBJP0coCjmlhJgVlwCUNSrhRlzHsPWfh9zHKYiGOSAUZM0El+rNgfgNXgiikTDAAkFc5XlLIBygJ0+PKIDTcRz8e5+FAE4AnnJ0qYySBZQaqQkgBAV8DEFqk6VyXPqVoNwUSMLLZ3+TIS+ZDytLh6wRPjj8wVBj0JhnLHEQwAAAABJRU5ErkJggg=="
    });
    
    function getListsAsText(lists){
        return lists.map((item, i)=>`${i+1} - ${item} (постов: ${Object.keys(topicsLists[item]).length})`).join("\n");
    }


    function initBtnSaveList(listName){
            GM_registerMenuCommand(listName, ()=>{
                let topics = Object.values(topicsLists[listName]);
/*              for(let tid in topicsLists[listName]){
                    topics.push(topicsLists[listName][tid]);
                }
*/                
                if(topics.length<1)return GM_notification('Список пуст');

                try {
                    topics = topicsAdapte(topics);   
                } catch (error) {
                    GM_notification('Ошибка при сохранении файла');
                    console.error(error);
                }
                
                
                const jsonData = JSON.stringify({"topics": topics}, null, 4);
                const blob = new Blob(['\uFEFF' + jsonData], { type: 'application/json;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                GM_download({
                    url: url,
                    name: listName.replace(/\s/g, '-')+'.json',
                    saveAs: true,
                    onload: function() {
                        URL.revokeObjectURL(url);

                    },
                    onerror: function(error) {
                        URL.revokeObjectURL(url);
                        console.error('Ошибка сохранения:', error);
                    }
                });

            }, {
                id:listName,
                title: `Сохранить в файл`,
                icon: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAxklEQVQ4T6WTDQ3CQAxGmQLmBBwQHCABHICDScDBJmE4mAQkgAMk8D3SI5fRHU2uSRPS+/r6s9KsKq3J8g/6vQny7tLd0CYAyYP56w+k1fvRfEyATgEezsEOrtJRqMsB5ALaytcO6KnYw+LoPnoPMOlh5wAuilE5FVoERKYodsAevBEAM8Zgoy52AICFesbiGKPYQfUI8yVSdS/neJIVO+AzzkcAmpsLqDokTrm3DUdP+ST995RpDwjtR4x9jAjzf2Mk8UfzBuRQLhEeCfwPAAAAAElFTkSuQmCC"
            });
        
    }
    Object.keys(topicsLists).forEach(listName=>initBtnSaveList(listName));
    
    function topicsAdapte(topics){
        const res = [];
        topics.forEach(topic=>{
            res.push({
                media: [],
                url: topic.url || null,
                title: topic.title
            });
            const resInd = res.length-1;
            for(const media of topic.media){
                switch (media.type) {
                    case 'text':
                        res[resInd].media.push({type: media.type, val: media.text || ''});
                        if(media.links_as_text)res[resInd].media[res[resInd].media.length-1].links_as_text = media.links_as_text;
                        break;
                    case 'link':
                        res[resInd].media.push({type: media.type, val: media.url || ''});
                        break;
                    case 'photo':
                        for (let i = 0; i < media.list.length; i++) {
                            res[resInd].media.push({
                                type: media.type, 
                                url: media.list[i] || '', 
                                photo_id: media.ids ? media.ids[i] : null, 
                                label: media.labels ? media.labels[i] : ''
                            });
                            if(media.gifs && media.gifs[i])res[resInd].media[res[resInd].media.length-1].mime = 'gif';
                        }
                        break;
                    default:
                        res[resInd].media.push(media);
                        break;
                }
            }
        });
        return res;
    }

    function odTopicMediaParse(elem){
        const res = {
            media: [],
            title: ''
        }

        if(!elem.matches('#mtLayerMain')){
            return null;
        }

        const mediaElems = elem.querySelectorAll('.mlr_cnt>.media-block');
        for(const m of mediaElems){

            const patterns = [
                ['[class*="media-link"]', getMediaLink],
                ['[class*="entity-link"]', getMediaLink],
                ['.media-poll', getMediaPoll],
                ['.media-text', getMediaText],
                ['.media-photos', getMediaPhoto],
                ['.media-video', getMediaVideo]
            ];
            for(let i = 0; i < patterns.length; i++){
                const p = patterns[i];
                if(m.matches(p[0])){
                    res.media.push(p[1](m));
                    break;
                }
            }    
        }

        if(res.media[0].text_tokens && res.media[0].text_tokens[0].type && res.media[0].text_tokens[0].type == 'header'){
            res.title = res.media[0].text_tokens[0].text;
        }

        return res;
    }

    function getMediaLink(elem){
        const res = {
            type: 'link',
            url: ''
        };

        const a = elem.querySelector('a.media-link_a,a.entity-link-v2_a');
        const title = a.getAttribute('title');
        if(title)res.title = title;

        const href = a.getAttribute('href');
        if(href)res.url = /^\//m.test(href) ? 'https://ok.ru'+href.split('?')[0] : href;

        return res;
    }

    function getMediaPoll(elem) {
        const res = {
            type: 'poll',
            question: elem.querySelector('.media-text_cnt').textContent || '',
            answers: [],
            images: []
        };

        const answersList = elem.querySelectorAll('li.poll_lst_li');
        for(const answer of answersList) {
            res.answers.push(answer.querySelector('.poll_n_w>.poll_n').textContent);
            const divImg = answer.querySelector('.poll_i_img');
            if(divImg){
                const style = divImg.getAttribute('style');
                if(style){
                    const match = style.match(/background-image:\s*url\((.+?)\)/);
                    if(match)res.images.push(match[1]);
                }
            }
        }  
        return res;
    }

    function getMediaPhoto(elem){
        const res = {
            type: 'photo',
            list: [],
            gif_poster_list: [],
            gifs: [],
            ids: [],
            labels: []
        };


        const imgDivs = elem.querySelectorAll('.media-photos_photo');    
        for(const div of imgDivs){
            let url, poster=null, id=null, gif=null, label = '';


            const gifDiv = div.querySelector('.gif');
            if(gifDiv){
                url = gifDiv.getAttribute('data-mp4src');
                poster = gifDiv.getAttribute('data-imagesrc');
                id = gifDiv.getAttribute('data-photoid');
                gif = gifDiv.getAttribute('data-gifsrc');
            }
    

            const img = div.querySelector('img.media-photos_img');
            if(img){	
                url = img.getAttribute('src');
                const match = (img.getAttribute('alt')||'').match(/(\d{8,})$/m);
                if(match)id = match[1];
            }
    
            if(!id){
                const mpi = div.querySelector('.media-photos_i');
                const dataL = stringToObject(mpi ? mpi.getAttribute('data-l'): '');
                id = dataL ? dataL.ti : null;
            }
    
            const imgLabel = div.querySelector('.media-photos_label');
            label = imgLabel ? imgLabel.textContent: '';
    
            if(url){
                res.list.push(url);
                res.gif_poster_list.push(poster);
                res.ids.push(id);
                res.labels.push(label);
                res.gifs.push(gif);
            }
        } 
        
        return res;
    }
    

    function getMediaVideo(elem){
        const res = {
            type: 'video',
            vid: null,
            poster: '',
            title: ''
        };

        const dataL = stringToObject(elem.getAttribute('data-l') || '');
        res.vid = dataL ? dataL.ti : null;


        const img = elem.querySelector('img.vid-card_img');
        res.poster = img ? img.getAttribute('src') : '';
       

        const a = elem.querySelector('a.video-card_n');
        res.title = a ? a.getAttribute('title') : '';
        
        return res;
    }

    function getMediaText(elem){

        const res = {
            type: 'text',
            text: '',
            text_tokens: [],
            links_as_text: []
        };
    

        const textBlock = elem.innerHTML.replace(/<img\s.+?alt="(.+?)".*?>/gi, '$1');
        const domParser = new DOMParser();
        const dcmnt = domParser.parseFromString(textBlock, "text/html");

        const mainElement = dcmnt.querySelector('.media-text_cnt_tx');
        res.text_tokens = concatTokensIsOneText(parseTextTokens(mainElement));
    

        for (let i=0; i<res.text_tokens.length; i++) { 
            const text_token = res.text_tokens[i];
            const tType = text_token.type;
    
            res.text += (tType == 'divider') ? '---' : text_token.text;
            

            if(text_token.link && res.links_as_text === undefined){
                res.text += (res.text.endsWith(' ')? '': ' ') + text_token.link;
            }
    
            if(i==res.text_tokens.length-1 || ((!res.text || res.text.endsWith("\n") || !tType || tType == 'tag') && 
                (!res.text_tokens[i+1].type || res.text_tokens[i+1].type == 'tag'))){
                continue;
            }
            
            res.text +="\n\n";
        }


        const links = mainElement.querySelectorAll('a[data-l*="linkExt"]');
        for(linkElem of links){
            res.links_as_text.push({
                text: linkElem.textContent,
                link: linkElem.nextSibling ? linkElem.nextSibling.textContent : linkElem.href
            });

            res.text.replace(' ' + res.links_as_text[res.links_as_text.length-1].link, '');
        }

        if(res.links_as_text.length<1){
            delete res.links_as_text;
        }
    

        if(res.text_tokens.length == 1 && isTokenOneText(res.text_tokens[0])){
            delete res.text_tokens;
        }
    
        return res;
    }

    function concatTokensIsOneText(tokens){

        if(!Array.isArray(tokens))return tokens;
        for (let i=tokens.length-1; i >= 0 ; i--){
            if(i>0 && isTokenOneText(tokens[i-1]) && isTokenOneText(tokens[i])){
                tokens[i-1].text += tokens[i].text;
                tokens.splice(i, 1);
            }
        }
        return Object.values(tokens);
    }
    
    function isTokenOneText(token){
        return !token.type && !token.font_styles && !token.link;
    }

    function parseTextTokens(textBlock){
	
        const res = [];

        for (const elem of textBlock.childNodes){

            if(elem.nodeType !== Node.TEXT_NODE && !elem.matches('h1,h2,a.__hashtag,a.rev_cnt_a-in-txt,ol,ul,li,br,.media-text-token,div.media-text-token__quote,span.media-text-style,.media-hr')){
                continue;
            }
            const data = {
                text: '',
                type: null,
                font_styles: null,
                link: null,
                text_tokens: []
            };
    
            if(elem.nodeType === Node.ELEMENT_NODE){
                switch (elem.tagName.toLocaleLowerCase()){
                    case 'h1':
                        data.type = 'header';
                        break;
                    case 'h2':
                        data.type = 'sub';
                        break;
                    case 'a':
                        if(elem.matches('.__hashtag')){
                            data.type = 'tag';
    
                        }else if(elem.matches('.rev_cnt_a-in-txt')){
                            data.link = elem.getAttribute('href');
                        }
                        data.text_tokens = null;
                        break;
                    case 'ol':
                    case 'ul':
                        data.type = elem.matches('.media-text-ol') ? 'o_list' : 'u_list';

                    case 'li':
                        data.text_tokens = parseTextTokens(elem);

                        if(data.text_tokens && data.text_tokens.length === 1 && isTokenOneText(data.text_tokens[0])){
                            data.text_tokens = null;
                        }
                        break;
                    case 'br':
                        data.text += "\n";
                        data.text_tokens = null;
                        break;
                    default:


                        if(elem.matches('div.media-text-token__h1')){
                            data.type = 'header';
                            
                        }else if(elem.matches('div.media-text-token__h2')){
                            data.type = 'sub';
    
                        }else if(elem.matches('div.media-text-token__quote')){
                            data.type = 'quote';
                            data.text_tokens = concatTokensIsOneText(parseTextTokens(elem));
                        }
    

                        if(elem.matches('.media-hr')){
                            data.type = 'divider';
                        }
    

                        if(elem.matches('span.media-text-style')){
                            data.font_styles = parseTextStyle(elem);
                            data.text_tokens = null;
                        }
                        break;
                }
    
            }else if(elem.nodeType === Node.TEXT_NODE){
                data.text_tokens = null;
            }
            
            data.text += data.type != 'divider' ? getInnerText(elem): '';
            res.push({});


            for(const key of Object.keys(data)) {
                if(data[key] !== null)res[res.length-1][key] = data[key];
            }
        }
        
        return res;
    }

    function parseTextStyle(elem){

        const res = [];
        [
            ['.__b', 'B'],
            ['.__i', 'I'],
            ['.__u', 'U'],
            ['.__s', 'S'],
            ['.__m', 'M']    
        ].forEach(p=>{
            if(elem.matches(p[0]) && (p[0] !== '.__i' || !elem.parentNode.matches('.media-text-token__quote')))
                res.push(p[1]);
        });

        return res.length>0 ? res: null;
    }

    function getInnerText(node){
        let res = '';
        const children = node.childNodes;
        if(children.length<1) return node.nodeValue !== null ? node.nodeValue : '';
    
        for(const child of children){
            if(child.nodeType === Node.TEXT_NODE){
                res += child.nodeValue;
            }else if(child.nodeType === Node.ELEMENT_NODE){

                if(child.matches('[class*="hidden"]'))continue;
                const tegName = child.tagName.toLocaleLowerCase();
                if(tegName == 'br'){
                    res += "\n";
                }else{
                    res+= getInnerText(child);
                    if(tegName == 'li')res += "\n";

                    /*if(res && !/\s$/.test(res) && tegName != 'a'){
                        res += tegName == 'li' ? "\n" :'';
                    }*/
                    
                }
            }
        }
        return res;
    }

})();

