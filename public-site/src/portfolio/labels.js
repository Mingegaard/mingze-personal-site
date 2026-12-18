export const portfolioPages = ['works', 'publications', 'snaps'];

const columns = [...portfolioPages, 'all', 'viewProject', 'contents', 'watch', 'nextProject', 'demo', 'cite', 'copied', 'previous', 'next', 'full', 'compact', 'filter', 'retry', 'projectSite'];
const rows = {
  en: ['Works','Publications','Snaps','All','View project','Contents','Watch video','Next project','Play demo','Copy citation','Copied','Previous photo','Next photo','Large photos','Contact sheet','Filter projects','Reload','Research site'],
  zh: ['作品','论文','随拍','全部','查看项目','目录','观看视频','下一个作品','播放演示','复制引用','已复制','上一张','下一张','大图','缩略图','筛选项目','重新加载','研究主页'],
  ja: ['作品','論文','スナップ','すべて','作品を見る','目次','動画を見る','次の作品','デモを再生','引用をコピー','コピーしました','前の写真','次の写真','大きく表示','サムネイル','作品を絞り込む','再読み込み','研究サイト'],
  es: ['Proyectos','Publicaciones','Fotos','Todo','Ver proyecto','Índice del proyecto','Ver vídeo','Siguiente proyecto','Reproducir demo','Copiar cita','Copiada','Foto anterior','Foto siguiente','Fotos grandes','Miniaturas','Filtrar proyectos','Recargar','Sitio del estudio'],
  fr: ['Projets','Publications','Photos','Tout','Voir le projet','Sommaire','Voir la vidéo','Projet suivant','Voir la démo','Copier la référence','Copiée','Photo précédente','Photo suivante','Grand format','Planche-contact','Filtrer les projets','Recharger','Site de recherche'],
  de: ['Projekte','Publikationen','Fotos','Alle','Projekt ansehen','Inhalt','Video ansehen','Nächstes Projekt','Demo abspielen','Zitat kopieren','Kopiert','Vorheriges Foto','Nächstes Foto','Großansicht','Kontaktbogen','Projekte filtern','Neu laden','Forschungsseite'],
  ru: ['Проекты','Публикации','Снимки','Все','Открыть проект','Содержание','Смотреть видео','Следующий проект','Смотреть демо','Копировать ссылку','Скопировано','Предыдущее фото','Следующее фото','Крупные фото','Миниатюры','Фильтр проектов','Обновить','Сайт исследования'],
  pt: ['Projetos','Publicações','Fotos','Todos','Ver projeto','Conteúdo','Ver vídeo','Próximo projeto','Ver demo','Copiar citação','Copiado','Foto anterior','Próxima foto','Fotos grandes','Miniaturas','Filtrar projetos','Recarregar','Site da pesquisa']
};
export const portfolioLabels = Object.fromEntries(Object.entries(rows).map(([lang, row]) =>
  [lang, Object.fromEntries(columns.map((key, i) => [key, row[i]]))]
));
