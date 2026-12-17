// i18n.js - Utilidad liviana de localización (chrome.i18n con fallback seguro)
'use strict';

function t(key, fallback) {
    try {
        if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getMessage === 'function') {
            const val = chrome.i18n.getMessage(key);
            if (val) return val;
        }
    } catch(e) {}
    return fallback !== undefined ? fallback : key;
}

function applyI18n(root) {
    try {
        if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function' && document && document.documentElement) {
            const lang = chrome.i18n.getUILanguage();
            if (lang) document.documentElement.lang = lang;
        }
    } catch(e) {}
    const scope = root || document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    scope.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        const val = t(key, '');
        if (val) el.textContent = val;
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        const key = el.getAttribute('data-i18n-placeholder');
        const val = t(key, '');
        if (val) el.setAttribute('placeholder', val);
    });
    scope.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        const key = el.getAttribute('data-i18n-aria-label');
        const val = t(key, '');
        if (val) el.setAttribute('aria-label', val);
    });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const key = el.getAttribute('data-i18n-title');
        const val = t(key, '');
        if (val) el.setAttribute('title', val);
    });
}
