/// <reference types="vite/client" />

// Local CSS modules are bundled by Vite and contain no runtime imports.
// Keep the type declaration explicit for optional lazily-loaded screens.
declare module '*.css';
