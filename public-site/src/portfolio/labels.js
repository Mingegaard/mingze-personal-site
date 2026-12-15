export const portfolioPages = ['works', 'publications', 'snaps'];

const columns = [...portfolioPages, 'all', 'gallery', 'index', 'viewProject', 'original', 'watch', 'role', 'timeframe', 'cite', 'copied', 'previous', 'next', 'full', 'compact', 'filter', 'retry'];
const rows = {
  en: ['Works','Publications','Snaps','All','Gallery','Index','View project','Original page','Watch video','Role','Period','Copy citation','Copied','Previous photo','Next photo','Large photos','Contact sheet','Filter projects','Reload'],
  zh: ['作品','论文','随拍','全部','画廊','目录','查看项目','旧站原文','观看视频','职责','时间','复制引用','已复制','上一张','下一张','大图','缩略图','筛选项目','重新加载'],
  ja: ['作品','論文','スナップ','すべて','ギャラリー','一覧','作品を見る','元のページ','動画を見る','担当','期間','引用をコピー','コピーしました','前の写真','次の写真','大きく表示','サムネイル','作品を絞り込む','再読み込み'],
  es: ['Proyectos','Publicaciones','Fotos','Todo','Galería','Índice','Ver proyecto','Página original','Ver vídeo','Rol','Periodo','Copiar cita','Copiada','Foto anterior','Foto siguiente','Fotos grandes','Miniaturas','Filtrar proyectos','Recargar'],
  fr: ['Projets','Publications','Photos','Tout','Galerie','Index','Voir le projet','Page originale','Voir la vidéo','Rôle','Période','Copier la référence','Copiée','Photo précédente','Photo suivante','Grand format','Planche-contact','Filtrer les projets','Recharger'],
  de: ['Projekte','Publikationen','Fotos','Alle','Galerie','Index','Projekt ansehen','Originalseite','Video ansehen','Rolle','Zeitraum','Zitat kopieren','Kopiert','Vorheriges Foto','Nächstes Foto','Großansicht','Kontaktbogen','Projekte filtern','Neu laden'],
  ru: ['Проекты','Публикации','Снимки','Все','Галерея','Список','Открыть проект','Исходная страница','Смотреть видео','Роль','Период','Копировать ссылку','Скопировано','Предыдущее фото','Следующее фото','Крупные фото','Миниатюры','Фильтр проектов','Обновить'],
  pt: ['Projetos','Publicações','Fotos','Todos','Galeria','Índice','Ver projeto','Página original','Ver vídeo','Função','Período','Copiar citação','Copiado','Foto anterior','Próxima foto','Fotos grandes','Miniaturas','Filtrar projetos','Recarregar']
};
export const portfolioLabels = Object.fromEntries(Object.entries(rows).map(([lang, row]) =>
  [lang, Object.fromEntries(columns.map((key, i) => [key, row[i]]))]
));
