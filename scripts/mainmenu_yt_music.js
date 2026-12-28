'use strict';

var MainMenuYTMusic = (function() {

    var _Init = function() {
        var elYTMusicHTML = $.GetContextPanel().FindChildTraverse('YTMusicHTML');
        if (elYTMusicHTML) {
            elYTMusicHTML.SetURL('https://music.youtube.com');
        }
    };

    function _OnHTMLFinishRequest(objHtmlEventTarget, sUrl) {
        var el = $.GetContextPanel().FindChildTraverse('YTMusicHTML');
        if (!el) return;

        var css = [
            // clear the page backgrounds
            'html,body,ytmusic-app,ytmusic-app-layout,ytmusic-browse-response,ytmusic-player-page,[id*=background]{background:transparent !important;}',
            'ytmusic-nav-bar,ytmusic-player-bar,ytmusic-guide-renderer{background:rgba(0,0,0,0.45) !important;}',

            // fonts
            '*{font-family:Stratum2,Arial Unicode MS,sans-serif !important;}',
            '.time-info{font-family:Stratum2 Regular Monodigit,Stratum2,sans-serif !important;}',

            // section headers
            'ytmusic-carousel-shelf-basic-header-renderer .title{font-weight:bold !important;font-style:italic !important;font-size:24px !important;color:rgb(150,150,150) !important;}',

            // tabs: sidebar and chips
            'ytmusic-guide-entry-renderer .title,ytmusic-chip-cloud-chip-renderer a,button{text-transform:uppercase;font-weight:bold !important;border-radius:2px !important;}',
            'ytmusic-chip-cloud-chip-renderer a{background:transparent !important;border:0 !important;}',
            'ytmusic-guide-entry-renderer[active] tp-yt-paper-item,ytmusic-chip-cloud-chip-renderer a:hover{background:rgba(80,160,210,0.3) !important;}',
            'ytmusic-guide-entry-renderer[active] .title,ytmusic-chip-cloud-chip-renderer a:hover *{color:rgb(110,200,245) !important;}',

            // rows and corners
            'ytmusic-responsive-list-item-renderer{border-bottom:1px solid rgba(255,255,255,0.15) !important;}',
            'img,ytmusic-search-box *{border-radius:0 !important;}',

            // scrollbar and progress bar
            '::-webkit-scrollbar{width:4px;background:transparent;}',
            '::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.3);}',
            'ytmusic-player-bar{--paper-slider-active-color:white;--paper-slider-knob-color:white;}'
        ].join('');

        el.SetURL("javascript:(function(){"
            + "var s=document.getElementById('cs-css');"
            + "if(!s){s=document.createElement('style');s.id='cs-css';"
            + "document.head.appendChild(s);}"
            + "s.textContent='" + css + "';"
            + "})();void(0);");
    }

    function _HTMLOpenPopupTab(objHtmlEventTarget, objHtml, sUrl) {
        SteamOverlayAPI.OpenUrlInOverlayOrExternalBrowser(sUrl);
    }

    return {
        Init: _Init,
        OnHTMLFinishRequest: _OnHTMLFinishRequest,
        HTMLOpenPopupTab: _HTMLOpenPopupTab
    };
})();

(function() {
    MainMenuYTMusic.Init();
    $.RegisterEventHandler("HTMLOpenPopupTab", $.GetContextPanel(), MainMenuYTMusic.HTMLOpenPopupTab);
    $.RegisterEventHandler("HTMLFinishRequest", $.GetContextPanel(), MainMenuYTMusic.OnHTMLFinishRequest);
})();
