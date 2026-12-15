export const UI_LANGUAGES = ["en", "es", "de", "fr", "it", "pt"] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

export function isUiLanguage(value: string): value is UiLanguage {
  return (UI_LANGUAGES as readonly string[]).includes(value);
}

export interface Dict {
  readonly login: string;
  readonly loginGoogle: string;
  readonly loginGithub: string;
  readonly games: string;
  readonly newGame: string;
  readonly noGames: string;
  readonly lastActivity: string;
  readonly untitled: string;
  readonly open: string;
  readonly back: string;
  readonly delete: string;
  readonly deleteWarning: string;
  readonly confirm: string;
  readonly cancel: string;
  readonly send: string;
  readonly busy: string;
  readonly edit: string;
  readonly editWarning: string;
  readonly restart: string;
  readonly restartWarning: string;
  readonly rawNotice: string;
  readonly notice: string;
  readonly alternatives: string;
  readonly errorGeneric: string;
  readonly settings: string;
  readonly uiLanguage: string;
  readonly playerLanguage: string;
  readonly styling: string;
  readonly streaming: string;
  readonly logout: string;
  readonly inputPlaceholder: string;
}

const EN: Dict = {
  login: "Sign in",
  loginGoogle: "Sign in with Google",
  loginGithub: "Sign in with GitHub",
  games: "Your games",
  newGame: "New game",
  noGames: "You have no games yet.",
  lastActivity: "Last activity",
  untitled: "Untitled",
  open: "Open",
  back: "Back",
  delete: "Delete",
  deleteWarning: "All turns and saves of this game will be deleted. This cannot be undone.",
  confirm: "Confirm",
  cancel: "Cancel",
  send: "Send",
  busy: "An operation is already running in this game.",
  edit: "Edit",
  editWarning: "Turns after this one will be discarded. Continue?",
  restart: "Restart the game?",
  restartWarning: "The current game will be reset to the beginning.",
  rawNotice: "Raw output: the styled version could not be delivered.",
  notice: "Notice",
  alternatives: "Did you mean one of these?",
  errorGeneric: "Something went wrong. Your text was kept.",
  settings: "Settings",
  uiLanguage: "Interface language",
  playerLanguage: "Writing language",
  styling: "Styling",
  streaming: "Stream output",
  logout: "Sign out",
  inputPlaceholder: "Type a command",
};

const DICTS: Record<UiLanguage, Dict> = {
  en: EN,
  es: {
    login: "Iniciar sesión",
    loginGoogle: "Entrar con Google",
    loginGithub: "Entrar con GitHub",
    games: "Tus partidas",
    newGame: "Nueva partida",
    noGames: "Aún no tienes partidas.",
    lastActivity: "Última actividad",
    untitled: "Sin título",
    open: "Abrir",
    back: "Volver",
    delete: "Borrar",
    deleteWarning: "Se eliminarán de forma irreversible todos los turnos y saves de esta partida.",
    confirm: "Confirmar",
    cancel: "Cancelar",
    send: "Enviar",
    busy: "Ya hay una operación en curso en esta partida.",
    edit: "Editar",
    editWarning: "Los turnos posteriores a este se descartarán. ¿Continuar?",
    restart: "¿Reiniciar la partida?",
    restartWarning: "La partida actual volverá al principio.",
    rawNotice: "Salida cruda: no se pudo entregar la versión estilizada.",
    notice: "Aviso",
    alternatives: "¿Quisiste decir una de estas?",
    errorGeneric: "Algo salió mal. Tu texto se ha conservado.",
    settings: "Ajustes",
    uiLanguage: "Idioma de la interfaz",
    playerLanguage: "Idioma de escritura",
    styling: "Estilización",
    streaming: "Mostrar salida en streaming",
    logout: "Cerrar sesión",
    inputPlaceholder: "Escribe un comando",
  },
  de: {
    login: "Anmelden",
    loginGoogle: "Mit Google anmelden",
    loginGithub: "Mit GitHub anmelden",
    games: "Deine Spiele",
    newGame: "Neues Spiel",
    noGames: "Du hast noch keine Spiele.",
    lastActivity: "Letzte Aktivität",
    untitled: "Ohne Titel",
    open: "Öffnen",
    back: "Zurück",
    delete: "Löschen",
    deleteWarning: "Alle Züge und Speicherstände dieses Spiels werden unwiderruflich gelöscht.",
    confirm: "Bestätigen",
    cancel: "Abbrechen",
    send: "Senden",
    busy: "In diesem Spiel läuft bereits ein Vorgang.",
    edit: "Bearbeiten",
    editWarning: "Die Züge nach diesem werden verworfen. Fortfahren?",
    restart: "Spiel neu starten?",
    restartWarning: "Das aktuelle Spiel wird auf den Anfang zurückgesetzt.",
    rawNotice: "Rohausgabe: Die gestylte Version konnte nicht geliefert werden.",
    notice: "Hinweis",
    alternatives: "Meintest du eine dieser Möglichkeiten?",
    errorGeneric: "Etwas ist schiefgelaufen. Dein Text wurde behalten.",
    settings: "Einstellungen",
    uiLanguage: "Oberflächensprache",
    playerLanguage: "Schreibsprache",
    styling: "Stilisierung",
    streaming: "Ausgabe streamen",
    logout: "Abmelden",
    inputPlaceholder: "Befehl eingeben",
  },
  fr: {
    login: "Se connecter",
    loginGoogle: "Se connecter avec Google",
    loginGithub: "Se connecter avec GitHub",
    games: "Tes parties",
    newGame: "Nouvelle partie",
    noGames: "Tu n’as encore aucune partie.",
    lastActivity: "Dernière activité",
    untitled: "Sans titre",
    open: "Ouvrir",
    back: "Retour",
    delete: "Supprimer",
    deleteWarning: "Tous les tours et sauvegardes de cette partie seront supprimés définitivement.",
    confirm: "Confirmer",
    cancel: "Annuler",
    send: "Envoyer",
    busy: "Une opération est déjà en cours dans cette partie.",
    edit: "Modifier",
    editWarning: "Les tours après celui-ci seront supprimés. Continuer ?",
    restart: "Redémarrer la partie ?",
    restartWarning: "La partie en cours reviendra au début.",
    rawNotice: "Sortie brute : la version stylisée n’a pas pu être livrée.",
    notice: "Avis",
    alternatives: "Vouliez-vous dire l’une de ces options ?",
    errorGeneric: "Une erreur est survenue. Ton texte a été conservé.",
    settings: "Réglages",
    uiLanguage: "Langue de l’interface",
    playerLanguage: "Langue d’écriture",
    styling: "Stylisation",
    streaming: "Afficher la sortie en flux",
    logout: "Se déconnecter",
    inputPlaceholder: "Tape une commande",
  },
  it: {
    login: "Accedi",
    loginGoogle: "Accedi con Google",
    loginGithub: "Accedi con GitHub",
    games: "Le tue partite",
    newGame: "Nuova partita",
    noGames: "Non hai ancora partite.",
    lastActivity: "Ultima attività",
    untitled: "Senza titolo",
    open: "Apri",
    back: "Indietro",
    delete: "Elimina",
    deleteWarning:
      "Tutti i turni e i salvataggi di questa partita verranno eliminati in modo irreversibile.",
    confirm: "Conferma",
    cancel: "Annulla",
    send: "Invia",
    busy: "Un’operazione è già in corso in questa partita.",
    edit: "Modifica",
    editWarning: "I turni successivi a questo verranno scartati. Continuare?",
    restart: "Riavviare la partita?",
    restartWarning: "La partita attuale tornerà all’inizio.",
    rawNotice: "Output grezzo: non è stato possibile consegnare la versione stilizzata.",
    notice: "Avviso",
    alternatives: "Intendevi una di queste?",
    errorGeneric: "Qualcosa è andato storto. Il tuo testo è stato conservato.",
    settings: "Impostazioni",
    uiLanguage: "Lingua dell’interfaccia",
    playerLanguage: "Lingua di scrittura",
    styling: "Stilizzazione",
    streaming: "Mostra output in streaming",
    logout: "Esci",
    inputPlaceholder: "Scrivi un comando",
  },
  pt: {
    login: "Entrar",
    loginGoogle: "Entrar com Google",
    loginGithub: "Entrar com GitHub",
    games: "Os teus jogos",
    newGame: "Novo jogo",
    noGames: "Ainda não tens jogos.",
    lastActivity: "Última atividade",
    untitled: "Sem título",
    open: "Abrir",
    back: "Voltar",
    delete: "Apagar",
    deleteWarning:
      "Todos os turnos e gravações desta partida serão apagados de forma irreversível.",
    confirm: "Confirmar",
    cancel: "Cancelar",
    send: "Enviar",
    busy: "Já há uma operação em curso nesta partida.",
    edit: "Editar",
    editWarning: "Os turnos posteriores a este serão descartados. Continuar?",
    restart: "Reiniciar o jogo?",
    restartWarning: "O jogo atual voltará ao início.",
    rawNotice: "Saída crua: não foi possível entregar a versão estilizada.",
    notice: "Aviso",
    alternatives: "Querias dizer uma destas?",
    errorGeneric: "Algo correu mal. O teu texto foi mantido.",
    settings: "Definições",
    uiLanguage: "Idioma da interface",
    playerLanguage: "Idioma de escrita",
    styling: "Estilização",
    streaming: "Mostrar saída em streaming",
    logout: "Terminar sessão",
    inputPlaceholder: "Escreve um comando",
  },
};

export function dictFor(lang: string): Dict {
  return isUiLanguage(lang) ? DICTS[lang] : EN;
}
