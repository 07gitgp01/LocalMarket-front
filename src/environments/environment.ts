/**
 * Configuration de développement.
 * L'API est appelée en relatif (/api/v1) : `ng serve` la relaie vers
 * http://localhost:8000 via proxy.conf.json, nginx fait de même en production.
 */
export const environment = {
    production: false,
    apiUrl: '/api/v1',
    appName: 'LocalMarket',
    appVersion: '1.0.0',
    googleMapsApiKey: '',
    pagination: {
        defaultPageSize: 12,
        pageSizeOptions: [12, 24, 48]
    },
    social: {
        facebook: 'https://facebook.com/localmarket.bf',
        instagram: 'https://instagram.com/localmarket.bf',
        whatsapp: '+22670000000'
    }
};
