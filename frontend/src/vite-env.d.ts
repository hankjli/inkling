/// <reference types="vite/client" />

interface ImportMetaEnv {
    // websocket URL of the Inkling backend. use wss:// in production.
    readonly VITE_WS_URL?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
