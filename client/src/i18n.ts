export const UI_LANGUAGES = ["en", "es", "de", "fr", "it", "pt"] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

/** Idiomas de escritura aceptados por el servidor, compartido con la conversación y el diálogo de nueva partida. */
export const PLAYER_LANGUAGES = ["auto", "en", "es", "de", "fr", "it", "pt"] as const;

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
  readonly loginNoMethods: string;
  readonly loginDevLabel: string;
  readonly loginDevSubmit: string;
  readonly authErrorInvalidState: string;
  readonly authErrorProviderError: string;
  readonly authErrorProviderDisabled: string;
  readonly serverUnavailable: string;
  readonly retry: string;
  readonly noStoriesAvailable: string;
  readonly lastActivity: string;
  readonly untitled: string;
  readonly open: string;
  readonly back: string;
  readonly delete: string;
  readonly deleteWarning: string;
  readonly confirm: string;
  readonly cancel: string;
  readonly creatingGame: string;
  readonly settingsNotSaved: string;
  readonly send: string;
  readonly busy: string;
  readonly edit: string;
  readonly editWarning: string;
  readonly restart: string;
  readonly restartWarning: string;
  readonly rawNotice: string;
  readonly chooseGame: string;
  readonly notice: string;
  readonly alternatives: string;
  readonly errorGeneric: string;
  readonly settings: string;
  readonly uiLanguage: string;
  readonly playerLanguage: string;
  readonly styling: string;
  readonly streaming: string;
  readonly elapsedSeconds: string;
  readonly logout: string;
  readonly inputPlaceholder: string;
  readonly errorIntroNotReached: string;
  readonly errorCreationFailed: string;
  readonly errorSaveUnavailable: string;
  readonly errorSessionEnded: string;
  readonly noSaveWarning: string;
  readonly noSaveConfirm: string;
  readonly noSaveNotice: string;
  readonly lockedGame: string;
}

const EN: Dict = {
  login: "Sign in",
  loginGoogle: "Sign in with Google",
  loginGithub: "Sign in with GitHub",
  games: "Your games",
  newGame: "New game",
  noGames: "You have no games yet.",
  loginNoMethods: "No sign-in method is configured on this server.",
  loginDevLabel: "Name (development login)",
  loginDevSubmit: "Enter",
  authErrorInvalidState: "The sign-in expired or was already used. Please try again.",
  authErrorProviderError: "The sign-in provider did not answer. Please try again.",
  authErrorProviderDisabled: "That sign-in method is not configured on the server.",
  serverUnavailable: "The server cannot be reached right now.",
  retry: "Retry",
  noStoriesAvailable: "There are no stories available on the server.",
  lastActivity: "Last activity",
  untitled: "Untitled",
  open: "Open",
  back: "Back",
  delete: "Delete",
  deleteWarning: "All turns and saves of this game will be deleted. This cannot be undone.",
  confirm: "Confirm",
  cancel: "Cancel",
  creatingGame: "Creating game…",
  settingsNotSaved: "The game was created, but its settings could not be saved.",
  send: "Send",
  busy: "An operation is already running in this game.",
  edit: "Edit",
  editWarning: "Turns after this one will be discarded. Continue?",
  restart: "Restart the game?",
  restartWarning: "The current game will be reset to the beginning.",
  rawNotice: "Raw output: the styled version could not be delivered.",
  chooseGame: "Choose a game or start a new one.",
  notice: "Notice",
  alternatives: "Did you mean one of these?",
  errorGeneric: "Something went wrong. Your text was kept.",
  settings: "Settings",
  uiLanguage: "Interface language",
  playerLanguage: "Writing language",
  styling: "Styling",
  streaming: "Stream output",
  elapsedSeconds: "Elapsed",
  logout: "Sign out",
  inputPlaceholder: "Type a command",
  errorIntroNotReached:
    "This game did not reach a playable prompt after its introduction, so the game could not be started.",
  errorCreationFailed: "The game could not be started. Please try again.",
  errorSaveUnavailable: "This game cannot be saved, so its turns cannot be edited.",
  errorSessionEnded: "This game has ended and cannot be continued.",
  noSaveWarning: "This game cannot be saved.",
  noSaveConfirm:
    "This game cannot be saved: the game will not be stored, and if you leave it you will not be able to continue it. Do you want to start it anyway?",
  noSaveNotice: "This game is not saved. If you leave it, you will not be able to continue it.",
  lockedGame: "Finished game",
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
    loginNoMethods: "Este servidor no tiene ningún método de inicio de sesión configurado.",
    loginDevLabel: "Nombre (login de desarrollo)",
    loginDevSubmit: "Entrar",
    authErrorInvalidState: "El inicio de sesión caducó o ya se usó. Inténtalo de nuevo.",
    authErrorProviderError: "El proveedor de inicio de sesión no respondió. Inténtalo de nuevo.",
    authErrorProviderDisabled: "Ese método de inicio de sesión no está configurado en el servidor.",
    serverUnavailable: "No se puede contactar con el servidor en este momento.",
    retry: "Reintentar",
    noStoriesAvailable: "No hay historias disponibles en el servidor.",
    lastActivity: "Última actividad",
    untitled: "Sin título",
    open: "Abrir",
    back: "Volver",
    delete: "Borrar",
    deleteWarning: "Se eliminarán de forma irreversible todos los turnos y saves de esta partida.",
    confirm: "Confirmar",
    cancel: "Cancelar",
    creatingGame: "Creando partida…",
    settingsNotSaved: "La partida se creó, pero no se pudieron guardar sus ajustes.",
    send: "Enviar",
    busy: "Ya hay una operación en curso en esta partida.",
    edit: "Editar",
    editWarning: "Los turnos posteriores a este se descartarán. ¿Continuar?",
    restart: "¿Reiniciar la partida?",
    restartWarning: "La partida actual volverá al principio.",
    rawNotice: "Salida cruda: no se pudo entregar la versión estilizada.",
    chooseGame: "Elige una partida o crea una nueva.",
    notice: "Aviso",
    alternatives: "¿Quisiste decir una de estas?",
    errorGeneric: "Algo salió mal. Tu texto se ha conservado.",
    settings: "Ajustes",
    uiLanguage: "Idioma de la interfaz",
    playerLanguage: "Idioma de escritura",
    styling: "Estilización",
    streaming: "Mostrar salida en streaming",
    elapsedSeconds: "Transcurrido",
    logout: "Cerrar sesión",
    inputPlaceholder: "Escribe un comando",
    errorIntroNotReached:
      "Este juego no llegó a un prompt jugable tras su introducción, así que no se pudo iniciar la partida.",
    errorCreationFailed: "No se pudo iniciar la partida. Inténtalo de nuevo.",
    errorSaveUnavailable: "Este juego no se puede guardar, así que sus turnos no se pueden editar.",
    errorSessionEnded: "Esta partida ha terminado y no puede continuarse.",
    noSaveWarning: "Este juego no se puede guardar.",
    noSaveConfirm:
      "Este juego no se puede guardar: la partida no se almacenará y, si la abandonas, no podrás continuarla. ¿Quieres empezarla de todos modos?",
    noSaveNotice: "Esta partida no se guarda. Si la abandonas, no podrás continuarla.",
    lockedGame: "Partida finalizada",
  },
  de: {
    login: "Anmelden",
    loginGoogle: "Mit Google anmelden",
    loginGithub: "Mit GitHub anmelden",
    games: "Deine Spiele",
    newGame: "Neues Spiel",
    noGames: "Du hast noch keine Spiele.",
    loginNoMethods: "Auf diesem Server ist keine Anmeldemethode eingerichtet.",
    loginDevLabel: "Name (Entwicklungs-Login)",
    loginDevSubmit: "Anmelden",
    authErrorInvalidState:
      "Die Anmeldung ist abgelaufen oder wurde bereits verwendet. Bitte versuche es erneut.",
    authErrorProviderError: "Der Anmeldedienst hat nicht geantwortet. Bitte versuche es erneut.",
    authErrorProviderDisabled: "Diese Anmeldemethode ist auf dem Server nicht eingerichtet.",
    serverUnavailable: "Der Server ist gerade nicht erreichbar.",
    retry: "Erneut versuchen",
    noStoriesAvailable: "Auf dem Server sind keine Geschichten verfügbar.",
    lastActivity: "Letzte Aktivität",
    untitled: "Ohne Titel",
    open: "Öffnen",
    back: "Zurück",
    delete: "Löschen",
    deleteWarning: "Alle Züge und Speicherstände dieses Spiels werden unwiderruflich gelöscht.",
    confirm: "Bestätigen",
    cancel: "Abbrechen",
    creatingGame: "Spiel wird erstellt…",
    settingsNotSaved:
      "Das Spiel wurde erstellt, aber die Einstellungen konnten nicht gespeichert werden.",
    send: "Senden",
    busy: "In diesem Spiel läuft bereits ein Vorgang.",
    edit: "Bearbeiten",
    editWarning: "Die Züge nach diesem werden verworfen. Fortfahren?",
    restart: "Spiel neu starten?",
    restartWarning: "Das aktuelle Spiel wird auf den Anfang zurückgesetzt.",
    rawNotice: "Rohausgabe: Die gestylte Version konnte nicht geliefert werden.",
    chooseGame: "Wähle ein Spiel oder starte ein neues.",
    notice: "Hinweis",
    alternatives: "Meintest du eine dieser Möglichkeiten?",
    errorGeneric: "Etwas ist schiefgelaufen. Dein Text wurde behalten.",
    settings: "Einstellungen",
    uiLanguage: "Oberflächensprache",
    playerLanguage: "Schreibsprache",
    styling: "Stilisierung",
    streaming: "Ausgabe streamen",
    elapsedSeconds: "Vergangen",
    logout: "Abmelden",
    inputPlaceholder: "Befehl eingeben",
    errorIntroNotReached:
      "Dieses Spiel hat nach seiner Einführung keinen spielbaren Prompt erreicht, daher konnte die Partie nicht gestartet werden.",
    errorCreationFailed:
      "Die Partie konnte nicht gestartet werden. Bitte versuche es erneut.",
    errorSaveUnavailable:
      "Dieses Spiel kann nicht gespeichert werden, daher lassen sich seine Züge nicht bearbeiten.",
    errorSessionEnded: "Diese Partie ist beendet und kann nicht fortgesetzt werden.",
    noSaveWarning: "Dieses Spiel kann nicht gespeichert werden.",
    noSaveConfirm:
      "Dieses Spiel kann nicht gespeichert werden: Die Partie wird nicht gespeichert, und wenn du sie verlässt, kannst du sie nicht fortsetzen. Willst du sie trotzdem starten?",
    noSaveNotice:
      "Diese Partie wird nicht gespeichert. Wenn du sie verlässt, kannst du sie nicht fortsetzen.",
    lockedGame: "Beendete Partie",
  },
  fr: {
    login: "Se connecter",
    loginGoogle: "Se connecter avec Google",
    loginGithub: "Se connecter avec GitHub",
    games: "Tes parties",
    newGame: "Nouvelle partie",
    noGames: "Tu n’as encore aucune partie.",
    loginNoMethods: "Aucune méthode de connexion n’est configurée sur ce serveur.",
    loginDevLabel: "Nom (connexion de développement)",
    loginDevSubmit: "Entrer",
    authErrorInvalidState: "La connexion a expiré ou a déjà été utilisée. Réessaie.",
    authErrorProviderError: "Le fournisseur de connexion n’a pas répondu. Réessaie.",
    authErrorProviderDisabled: "Cette méthode de connexion n’est pas configurée sur le serveur.",
    serverUnavailable: "Le serveur est injoignable pour le moment.",
    retry: "Réessayer",
    noStoriesAvailable: "Aucune histoire n’est disponible sur le serveur.",
    lastActivity: "Dernière activité",
    untitled: "Sans titre",
    open: "Ouvrir",
    back: "Retour",
    delete: "Supprimer",
    deleteWarning: "Tous les tours et sauvegardes de cette partie seront supprimés définitivement.",
    confirm: "Confirmer",
    cancel: "Annuler",
    creatingGame: "Création de la partie…",
    settingsNotSaved: "La partie a été créée, mais ses paramètres n'ont pas pu être enregistrés.",
    send: "Envoyer",
    busy: "Une opération est déjà en cours dans cette partie.",
    edit: "Modifier",
    editWarning: "Les tours après celui-ci seront supprimés. Continuer ?",
    restart: "Redémarrer la partie ?",
    restartWarning: "La partie en cours reviendra au début.",
    rawNotice: "Sortie brute : la version stylisée n’a pas pu être livrée.",
    chooseGame: "Choisissez une partie ou commencez-en une nouvelle.",
    notice: "Avis",
    alternatives: "Vouliez-vous dire l’une de ces options ?",
    errorGeneric: "Une erreur est survenue. Ton texte a été conservé.",
    settings: "Réglages",
    uiLanguage: "Langue de l’interface",
    playerLanguage: "Langue d’écriture",
    styling: "Stylisation",
    streaming: "Afficher la sortie en flux",
    elapsedSeconds: "Écoulé",
    logout: "Se déconnecter",
    inputPlaceholder: "Tape une commande",
    errorIntroNotReached:
      "Ce jeu n’a pas atteint une invite jouable après son introduction : la partie n’a pas pu démarrer.",
    errorCreationFailed: "La partie n’a pas pu démarrer. Veuillez réessayer.",
    errorSaveUnavailable:
      "Ce jeu ne peut pas être sauvegardé : ses tours ne peuvent donc pas être modifiés.",
    errorSessionEnded: "Cette partie est terminée et ne peut pas être poursuivie.",
    noSaveWarning: "Ce jeu ne peut pas être sauvegardé.",
    noSaveConfirm:
      "Ce jeu ne peut pas être sauvegardé : la partie ne sera pas conservée et, si tu la quittes, tu ne pourras pas la reprendre. Veux-tu quand même la commencer ?",
    noSaveNotice:
      "Cette partie n’est pas sauvegardée. Si tu la quittes, tu ne pourras pas la reprendre.",
    lockedGame: "Partie terminée",
  },
  it: {
    login: "Accedi",
    loginGoogle: "Accedi con Google",
    loginGithub: "Accedi con GitHub",
    games: "Le tue partite",
    newGame: "Nuova partita",
    noGames: "Non hai ancora partite.",
    loginNoMethods: "Nessun metodo di accesso è configurato su questo server.",
    loginDevLabel: "Nome (accesso di sviluppo)",
    loginDevSubmit: "Entra",
    authErrorInvalidState: "L’accesso è scaduto o è già stato usato. Riprova.",
    authErrorProviderError: "Il fornitore di accesso non ha risposto. Riprova.",
    authErrorProviderDisabled: "Questo metodo di accesso non è configurato sul server.",
    serverUnavailable: "Il server non è raggiungibile al momento.",
    retry: "Riprova",
    noStoriesAvailable: "Nessuna storia è disponibile sul server.",
    lastActivity: "Ultima attività",
    untitled: "Senza titolo",
    open: "Apri",
    back: "Indietro",
    delete: "Elimina",
    deleteWarning:
      "Tutti i turni e i salvataggi di questa partita verranno eliminati in modo irreversibile.",
    confirm: "Conferma",
    cancel: "Annulla",
    creatingGame: "Creazione della partita…",
    settingsNotSaved:
      "La partita è stata creata, ma non è stato possibile salvare le impostazioni.",
    send: "Invia",
    busy: "Un’operazione è già in corso in questa partita.",
    edit: "Modifica",
    editWarning: "I turni successivi a questo verranno scartati. Continuare?",
    restart: "Riavviare la partita?",
    restartWarning: "La partita attuale tornerà all’inizio.",
    rawNotice: "Output grezzo: non è stato possibile consegnare la versione stilizzata.",
    chooseGame: "Scegli una partita o creane una nuova.",
    notice: "Avviso",
    alternatives: "Intendevi una di queste?",
    errorGeneric: "Qualcosa è andato storto. Il tuo testo è stato conservato.",
    settings: "Impostazioni",
    uiLanguage: "Lingua dell’interfaccia",
    playerLanguage: "Lingua di scrittura",
    styling: "Stilizzazione",
    streaming: "Mostra output in streaming",
    elapsedSeconds: "Trascorso",
    logout: "Esci",
    inputPlaceholder: "Scrivi un comando",
    errorIntroNotReached:
      "Questo gioco non ha raggiunto un prompt giocabile dopo l’introduzione, quindi la partita non è potuta partire.",
    errorCreationFailed: "La partita non è potuta iniziare. Riprova.",
    errorSaveUnavailable:
      "Questo gioco non può essere salvato, quindi i suoi turni non possono essere modificati.",
    errorSessionEnded: "Questa partita è terminata e non può essere continuata.",
    noSaveWarning: "Questo gioco non può essere salvato.",
    noSaveConfirm:
      "Questo gioco non può essere salvato: la partita non verrà conservata e, se la abbandoni, non potrai continuarla. Vuoi iniziare comunque?",
    noSaveNotice: "Questa partita non viene salvata. Se la abbandoni, non potrai continuarla.",
    lockedGame: "Partita terminata",
  },
  pt: {
    login: "Entrar",
    loginGoogle: "Entrar com Google",
    loginGithub: "Entrar com GitHub",
    games: "Os teus jogos",
    newGame: "Novo jogo",
    noGames: "Ainda não tens jogos.",
    loginNoMethods: "Nenhum método de início de sessão está configurado neste servidor.",
    loginDevLabel: "Nome (início de sessão de desenvolvimento)",
    loginDevSubmit: "Entrar",
    authErrorInvalidState: "O início de sessão expirou ou já foi usado. Tenta de novo.",
    authErrorProviderError: "O fornecedor de início de sessão não respondeu. Tenta de novo.",
    authErrorProviderDisabled: "Este método de início de sessão não está configurado no servidor.",
    serverUnavailable: "Não é possível contactar o servidor neste momento.",
    retry: "Tentar de novo",
    noStoriesAvailable: "Não há histórias disponíveis no servidor.",
    lastActivity: "Última atividade",
    untitled: "Sem título",
    open: "Abrir",
    back: "Voltar",
    delete: "Apagar",
    deleteWarning:
      "Todos os turnos e gravações desta partida serão apagados de forma irreversível.",
    confirm: "Confirmar",
    cancel: "Cancelar",
    creatingGame: "A criar o jogo…",
    settingsNotSaved: "O jogo foi criado, mas não foi possível guardar as suas definições.",
    send: "Enviar",
    busy: "Já há uma operação em curso nesta partida.",
    edit: "Editar",
    editWarning: "Os turnos posteriores a este serão descartados. Continuar?",
    restart: "Reiniciar o jogo?",
    restartWarning: "O jogo atual voltará ao início.",
    rawNotice: "Saída crua: não foi possível entregar a versão estilizada.",
    chooseGame: "Escolhe uma partida ou cria uma nova.",
    notice: "Aviso",
    alternatives: "Querias dizer uma destas?",
    errorGeneric: "Algo correu mal. O teu texto foi mantido.",
    settings: "Definições",
    uiLanguage: "Idioma da interface",
    playerLanguage: "Idioma de escrita",
    styling: "Estilização",
    streaming: "Mostrar saída em streaming",
    elapsedSeconds: "Decorrido",
    logout: "Terminar sessão",
    inputPlaceholder: "Escreve um comando",
    errorIntroNotReached:
      "Este jogo não chegou a um prompt jogável após a introdução, por isso não foi possível iniciar a partida.",
    errorCreationFailed: "Não foi possível iniciar a partida. Tenta de novo.",
    errorSaveUnavailable:
      "Este jogo não pode ser guardado, por isso os seus turnos não podem ser editados.",
    errorSessionEnded: "Esta partida acabou e não pode ser retomada.",
    noSaveWarning: "Este jogo não pode ser guardado.",
    noSaveConfirm:
      "Este jogo não pode ser guardado: a partida não será guardada e, se a abandonares, não poderás continuá-la. Queres começar na mesma?",
    noSaveNotice: "Esta partida não é guardada. Se a abandonares, não poderás continuá-la.",
    lockedGame: "Partida terminada",
  },
};

export function dictFor(lang: string): Dict {
  return isUiLanguage(lang) ? DICTS[lang] : EN;
}
