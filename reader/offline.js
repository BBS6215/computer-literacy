// The file edition uses a classic local script to load the index without fetch.
const literacyOffline = (() => {
 'use strict';
 const pages = JSON.parse(document.getElementById('offline-book-pages').textContent);
 return {
  target(href) {
   if (href.startsWith('#')) return href;
   const [route, fragment] = href.split('#', 2);
   return pages[route] + (fragment ? '#' + fragment : '');
  },
  get storageKey() {
   return 'unclebei:literacy:offline:v1:' + new URL('.', location.href).pathname;
  },
  loadIndex(file) {
   return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = file;
    script.onload = () => {
     const data = globalThis.literacySearch;
     delete globalThis.literacySearch;
     script.remove();
     resolve(data);
    };
    script.onerror = () => {
     script.remove();
     reject(new Error('搜索索引加载失败'));
    };
    document.head.append(script);
   });
  }
 };
})();
