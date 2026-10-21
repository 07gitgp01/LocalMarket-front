/**
 * Configuration de production (remplace environment.ts au build, cf. angular.json).
 * Aucun secret ici : tout ce qui est dans ce fichier est public dans le bundle.
 */
export const environment = {
    production: true,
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
