const keys = ['newChat', 'settings', 'language', 'appearance', 'light', 'dark', 'system', 'close', 'collapseSidebar', 'expandSidebar', 'navigation', 'skipContent', 'guestbook', 'settingsHint', 'portraitTitle', 'readReplies'];
const rows = {
  zh: ['新会话', '设置', '语言', '外观', '浅色', '深色', '跟随系统', '关闭', '收起侧边栏', '展开侧边栏', '网站导航', '跳转到正文', '留言板', '让这里更符合你的阅读习惯。', '铭泽的 ASCII 数字人', '朗读回答'],
  en: ['New chat', 'Settings', 'Language', 'Appearance', 'Light', 'Dark', 'System', 'Close', 'Collapse sidebar', 'Expand sidebar', 'Site navigation', 'Skip to content', 'Guestbook', 'Make yourself at home.', 'ASCII portrait of Mingze', 'Read replies aloud'],
  ja: ['新しいチャット', '設定', '言語', '外観', 'ライト', 'ダーク', 'システム', '閉じる', 'サイドバーを閉じる', 'サイドバーを開く', 'サイトのナビゲーション', '本文へ移動', 'ゲストブック', '読みやすい表示に調整できます。', '銘澤の ASCII ポートレート', '回答を読み上げる'],
  es: ['Nuevo chat', 'Ajustes', 'Idioma', 'Apariencia', 'Claro', 'Oscuro', 'Sistema', 'Cerrar', 'Contraer barra lateral', 'Expandir barra lateral', 'Navegación', 'Ir al contenido', 'Libro de visitas', 'Elige cómo prefieres leer.', 'Retrato ASCII de Mingze', 'Leer respuestas en voz alta'],
  fr: ['Nouvelle discussion', 'Paramètres', 'Langue', 'Apparence', 'Clair', 'Sombre', 'Système', 'Fermer', 'Réduire la barre latérale', 'Développer la barre latérale', 'Navigation', 'Aller au contenu', 'Livre d’or', 'Choisissez votre confort de lecture.', 'Portrait ASCII de Mingze', 'Lire les réponses à voix haute'],
  de: ['Neuer Chat', 'Einstellungen', 'Sprache', 'Darstellung', 'Hell', 'Dunkel', 'System', 'Schließen', 'Seitenleiste einklappen', 'Seitenleiste ausklappen', 'Navigation', 'Zum Inhalt', 'Gästebuch', 'Passe die Ansicht deinen Vorlieben an.', 'ASCII-Porträt von Mingze', 'Antworten vorlesen'],
  ru: ['Новый чат', 'Настройки', 'Язык', 'Оформление', 'Светлое', 'Тёмное', 'Системное', 'Закрыть', 'Свернуть панель', 'Развернуть панель', 'Навигация', 'Перейти к содержимому', 'Гостевая книга', 'Настройте удобный вид страницы.', 'ASCII-портрет Минцзэ', 'Озвучивать ответы'],
  pt: ['Nova conversa', 'Configurações', 'Idioma', 'Aparência', 'Claro', 'Escuro', 'Sistema', 'Fechar', 'Recolher barra lateral', 'Expandir barra lateral', 'Navegação', 'Ir para o conteúdo', 'Livro de visitas', 'Escolha sua forma de leitura.', 'Retrato ASCII de Mingze', 'Ler respostas em voz alta'],
};
export const shellLocales = Object.fromEntries(Object.entries(rows).map(([locale, values]) => [locale, Object.fromEntries(keys.map((key, i) => [key, values[i]]))]));
export const languages = [['zh', '简体中文'], ['en', 'English'], ['ja', '日本語'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['ru', 'Русский'], ['pt', 'Português']];
export function translator(dictionaries, locale) {
  return (key, values = {}) => {
    const text = dictionaries[locale]?.[key] ?? dictionaries.en?.[key] ?? dictionaries.zh?.[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match);
  };
}

const badgeKeys = ['badgeHome', 'chatPage', 'personalBadge', 'showBadge', 'hideBadge', 'badgeOwner', 'badgeDiscipline', 'badgeGesture', 'enterChat'];
const badgeRows = {
  zh: ['首页', '对话', '个人工牌', '展开个人工牌', '收起个人工牌', '高铭泽', '人机交互与 AI 产品', '拖动工牌，轻点翻面', '和我聊聊'],
  en: ['Home', 'Chat', 'ID badge', 'Show ID badge', 'Hide ID badge', 'Mingze Gao', 'Human–computer interaction and AI products', 'Drag the badge. Tap to flip.', 'Chat with me'],
  ja: ['ホーム', 'チャット', 'IDカード', 'IDカードを開く', 'IDカードを閉じる', '高銘澤', 'ヒューマンコンピュータインタラクションと AI プロダクト', 'ドラッグで揺らし、タップで裏返す', '話しかける'],
  es: ['Inicio', 'Chat', 'Credencial', 'Mostrar credencial', 'Ocultar credencial', 'Mingze Gao', 'Interacción persona-ordenador y productos de IA', 'Arrastra la tarjeta. Tócala para girarla.', 'Habla conmigo'],
  fr: ['Accueil', 'Discussion', 'Badge', 'Afficher le badge', 'Masquer le badge', 'Mingze Gao', 'Interaction humain-machine et produits IA', 'Faites glisser le badge. Touchez-le pour le retourner.', 'Discuter avec moi'],
  de: ['Startseite', 'Chat', 'Ausweis', 'Ausweis anzeigen', 'Ausweis ausblenden', 'Mingze Gao', 'Mensch-Computer-Interaktion und KI-Produkte', 'Ausweis ziehen oder zum Wenden antippen.', 'Mit mir chatten'],
  ru: ['Главная', 'Чат', 'Бейдж', 'Показать бейдж', 'Скрыть бейдж', 'Mingze Gao', 'Взаимодействие человека и компьютера и ИИ-продукты', 'Потяните бейдж или нажмите, чтобы перевернуть.', 'Начать разговор'],
  pt: ['Início', 'Conversa', 'Crachá', 'Mostrar crachá', 'Ocultar crachá', 'Mingze Gao', 'Interação humano-computador e produtos de IA', 'Arraste o crachá. Toque para o virar.', 'Fale comigo'],
};
for (const [locale, values] of Object.entries(badgeRows)) {
  Object.assign(shellLocales[locale], Object.fromEntries(badgeKeys.map((key, index) => [key, values[index]])));
}
