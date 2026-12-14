import { getCachedMiddlewareSettings, type Env } from './api/_auth';

const DEFAULT_EXCLUDE = '/admin,/submit,/privacy,/terms,/refund';
const DEFAULT_ADS_ENABLED = '1';

function isExcludedPath(pathname: string, excludeRaw: string): boolean {
  const list = (excludeRaw || DEFAULT_EXCLUDE)
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const rule of list) {
    if (rule === '/' && (pathname === '/' || pathname === '')) return true;
    if (rule !== '/' && (pathname === rule || pathname.startsWith(rule.endsWith('/') ? rule : rule + '/') || pathname.startsWith(rule))) {
      return true;
    }
  }
  return false;
}

function buildAdLoaderScript(payload: {
  lazy: boolean;
  headHtml: string;
  top: string;
  inArticle: string;
  bottom: string;
  sidebar: string;
}): string {
  const jsonPayload = JSON.stringify(payload).replace(/<\//g, '<\\/');
  return `<script>(function(){var C=${jsonPayload};var ran=false;function execHtml(el,html){if(!el)return;el.innerHTML=html;var sc=el.querySelectorAll('script');for(var i=0;i<sc.length;i++){var o=sc[i];if(!o||!o.parentNode)continue;var n=document.createElement('script');for(var j=0;j<o.attributes.length;j++){n.setAttribute(o.attributes[j].name,o.attributes[j].value);}if(o.textContent)n.textContent=o.textContent;o.parentNode.replaceChild(n,o);}}function wrapSlot(html,cls){var d=document.createElement('div');d.className='mf-ad-slot my-6 mx-auto max-w-4xl px-4 '+(cls||'');d.innerHTML='<div style="font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;text-align:center;margin-bottom:4px;">Advertisement</div><div class="mf-ad-body flex justify-center overflow-x-auto" style="min-height:90px;"></div>';execHtml(d.querySelector('.mf-ad-body'),html);return d;}function mount(){if(ran)return;ran=true;if(C.headHtml&&document.head){var tmp=document.createElement('div');execHtml(tmp,C.headHtml);while(tmp.firstChild)document.head.appendChild(tmp.firstChild);}var main=document.querySelector('main')||document.querySelector('article');if(!main)return;if(C.top){main.insertBefore(wrapSlot(C.top,''),main.firstChild);}if(C.inArticle){var secs=main.querySelectorAll('section,h2');var target=secs.length>=2?secs[1]:secs[0];if(target&&target.parentNode){target.parentNode.insertBefore(wrapSlot(C.inArticle,''),target.nextSibling);}}if(C.bottom){main.appendChild(wrapSlot(C.bottom,''));}if(C.sidebar){var sb=document.querySelector('[data-ad-slot="sidebar"]')||document.querySelector('aside');if(sb){sb.appendChild(wrapSlot(C.sidebar,'hidden lg:block'));}}}if(!C.lazy){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();}else{var t=setTimeout(mount,2000);var fire=function(){clearTimeout(t);mount();};['scroll','pointerdown','keydown'].forEach(function(ev){window.addEventListener(ev,fire,{once:true,passive:true});});}})();<\/script>`;
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  next: () => Promise<Response>;
}): Promise<Response> => {
  const url = new URL(context.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) {
    return context.next();
  }

  const res = await context.next();
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/html') || !context.env.DB) return res;

  try {
    const map = await getCachedMiddlewareSettings(context.env.DB);

    const escAttr = (s: string) => s.replace(/"/g, '&quot;').replace(/</g, '').replace(/>/g, '');
    let headInject = '';
    if (map.gsc_verification) {
      headInject += `<meta name="google-site-verification" content="${escAttr(map.gsc_verification)}" />`;
    }
    if (map.bing_verification) {
      headInject += `<meta name="msvalidate.01" content="${escAttr(map.bing_verification)}" />`;
    }
    if (map.head_custom_html) {
      headInject += map.head_custom_html;
    }

    const adsEnabled = (map.ads_enabled !== undefined ? map.ads_enabled : DEFAULT_ADS_ENABLED) === '1';
    const lazyLoad = (map.ads_lazy_load !== undefined ? map.ads_lazy_load : '1') === '1';
    const excluded = isExcludedPath(url.pathname, map.ads_exclude_paths || '');

    let bodyInject = '';
    if (adsEnabled && !excluded) {
      const adsHead = map.ads_head_html || '';
      const top = map.ad_slot_top || '';
      const inArticle = map.ad_slot_in_article || '';
      const bottom = map.ad_slot_bottom || '';
      const sidebar = map.ad_slot_sidebar || '';

      if (adsHead && !lazyLoad) {
        headInject += adsHead;
      }
      if ((adsHead && lazyLoad) || top || inArticle || bottom || sidebar) {
        bodyInject = buildAdLoaderScript({
          lazy: lazyLoad,
          headHtml: lazyLoad ? adsHead : '',
          top,
          inArticle,
          bottom,
          sidebar,
        });
      }
    }

    if (!headInject && !bodyInject) return res;

    let rewriter = new (globalThis as any).HTMLRewriter();
    if (headInject) {
      rewriter = rewriter.on('head', {
        element(el: any) {
          el.append(headInject, { html: true });
        },
      });
    }
    if (bodyInject) {
      rewriter = rewriter.on('body', {
        element(el: any) {
          el.append(bodyInject, { html: true });
        },
      });
    }
    return rewriter.transform(res);
  } catch {
    return res;
  }
};
