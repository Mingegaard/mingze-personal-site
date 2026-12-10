const keys = ['chatThinking', 'voiceLoading', 'voiceRetry', 'voicePlay', 'voiceFailed'];
const labels = {
  zh: ['正在准备回答', '正在生成语音', '重新播放', '请点击重新播放以开启声音。', '语音暂时无法播放，请重试。'],
  en: ['Preparing reply', 'Generating audio', 'Play again', 'Select Play again to enable audio.', 'Audio is temporarily unavailable. Try again.'],
  ja: ['回答を準備中', '音声を生成中', 'もう一度再生', 'もう一度再生を選んでください。', '音声を再生できません。もう一度お試しください。'],
  es: ['Preparando la respuesta', 'Generando el audio', 'Volver a reproducir', 'Pulsa Volver a reproducir para activar el sonido.', 'El audio no está disponible. Inténtalo de nuevo.'],
  fr: ['Préparation de la réponse', 'Génération de l’audio', 'Réécouter', 'Cliquez sur Réécouter pour activer le son.', 'Audio temporairement indisponible. Réessayez.'],
  de: ['Antwort wird vorbereitet', 'Audio wird erzeugt', 'Erneut abspielen', 'Wähle Erneut abspielen, um den Ton zu aktivieren.', 'Audio ist gerade nicht verfügbar. Bitte erneut versuchen.'],
  ru: ['Готовлю ответ', 'Готовлю озвучку', 'Воспроизвести снова', 'Нажмите «Воспроизвести снова», чтобы включить звук.', 'Аудио временно недоступно. Попробуйте снова.'],
  pt: ['Preparando a resposta', 'Gerando áudio', 'Reproduzir novamente', 'Selecione Reproduzir novamente para ativar o som.', 'O áudio está indisponível. Tente novamente.'],
};
export const voiceLocales = Object.fromEntries(Object.entries(labels).map(([locale, row]) => [
  locale, Object.fromEntries(keys.map((key, i) => [key, row[i]])),
]));
