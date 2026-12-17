(() => {
  'use strict';

  const TTR = globalThis.TTR ??= {};
  const scriptURL = globalThis.document?.currentScript?.src;

  class OfflineApp {
    constructor({ onChange = () => {}, canReload = () => true } = {}) {
      this.onChange = onChange;
      this.canReload = canReload;
      this.base = new URL('../../', scriptURL || new URL('./src/pwa/app.js', location.href));
      this.events = new AbortController();
      this.watched = new WeakSet();
      this.registration = null;
      this.prompt = null;
      this.started = false;
      this.disposed = false;
      this.reloadRequested = false;
      this.lastCheck = 0;
      this.container = null;
      this.controller = null;
      this.displayMode = matchMedia('(display-mode: standalone)');
      this.state = {
        status: 'checking',
        offline: !navigator.onLine,
        installed: this.displayMode.matches || navigator.standalone === true,
        canInstall: false,
        updateReady: false,
        reloadPending: false,
        applying: false,
        version: '',
        availableVersion: '',
        reason: '',
        error: ''
      };
    }

    refresh() {
      this.state.offline = !navigator.onLine;
      this.state.canInstall = Boolean(this.prompt) && !this.state.installed;
      this.state.updateReady = Boolean(this.registration?.waiting) || this.state.reloadPending;
      if (!this.disposed) this.onChange({ ...this.state });
    }

    async start() {
      if (this.started || this.disposed) return;
      this.started = true;
      const { signal } = this.events;
      window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        this.prompt = event;
        this.refresh();
      }, { signal });
      window.addEventListener('appinstalled', () => {
        this.prompt = null;
        this.state.installed = true;
        this.refresh();
      }, { signal });
      window.addEventListener('offline', () => this.refresh(), { signal });
      window.addEventListener('online', () => {
        this.refresh();
        void this.checkForUpdate();
      }, { signal });
      this.displayMode.addEventListener('change', () => {
        this.state.installed = this.displayMode.matches || navigator.standalone === true;
        this.refresh();
      }, { signal });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && Date.now() - this.lastCheck > 60_000) void this.checkForUpdate();
      }, { signal });
      if (!['http:', 'https:'].includes(location.protocol) || !isSecureContext || !('serviceWorker' in navigator)) {
        this.state.status = 'unsupported';
        this.state.reason = location.protocol === 'file:' ? 'file' : !isSecureContext ? 'insecure' : 'browser';
        this.refresh();
        return;
      }

      try {
        this.container = navigator.serviceWorker;
        this.controller = this.container.controller;
      } catch {
        this.state.status = 'error';
        this.state.error = 'registration';
        this.refresh();
        return;
      }
      this.container.addEventListener('controllerchange', () => {
        const previous = this.controller;
        this.controller = this.container.controller;
        if (previous && previous !== this.controller) this.state.reloadPending = true;
        if (this.state.applying && this.canReload()) {
          this.reload();
          return;
        }
        this.state.applying = false;
        void this.readStatus(this.controller);
      }, { signal });
      this.refresh();
      await this.connect();
    }

    async connect() {
      if (this.disposed) return false;
      if (!this.container) {
        this.state.status = 'error';
        this.state.error = 'registration';
        this.refresh();
        return false;
      }
      if (!this.controller) this.state.status = 'checking';
      this.refresh();
      try {
        const registration = await this.container.register(new URL('sw.js', this.base), {
          scope: this.base.href, updateViaCache: 'none'
        });
        if (this.disposed) return false;
        if (registration !== this.registration) {
          this.registration = registration;
          registration.addEventListener('updatefound', () => this.watch(registration.installing), {
            signal: this.events.signal
          });
        }
        this.watch(this.registration.installing);
        this.watch(this.registration.waiting);
        this.watch(this.registration.active);
        this.refresh();
        return true;
      } catch {
        if (this.controller) await this.readStatus(this.controller);
        else {
          this.state.status = 'error';
          this.state.error = 'registration';
          this.refresh();
        }
        return false;
      }
    }

    watch(worker) {
      if (!worker || this.watched.has(worker)) return;
      this.watched.add(worker);
      let installed = ['installed', 'activating', 'activated'].includes(worker.state);
      const changed = () => {
        if (['installed', 'activating', 'activated'].includes(worker.state)) installed = true;
        if (worker.state === 'activated') {
          if (this.state.applying && this.canReload()) {
            this.reload();
            return;
          }
          this.state.applying = false;
          void this.readStatus(worker);
        } else if (worker.state === 'installing' && !this.registration.active) {
          this.state.status = 'installing';
        } else if (worker.state === 'redundant' && !installed) {
          this.state.error = 'download';
          if (!this.registration.active) this.state.status = 'error';
        }
        this.refresh();
      };
      worker.addEventListener('statechange', changed, { signal: this.events.signal });
      changed();
    }

    request(worker, type) {
      return new Promise((resolve, reject) => {
        const channel = new MessageChannel();
        const finish = (error, result) => {
          clearTimeout(timer);
          channel.port1.close();
          channel.port2.close();
          error ? reject(error) : resolve(result);
        };
        const timer = setTimeout(() => finish(new Error('Offline worker did not answer')), 5_000);
        channel.port1.onmessage = event => finish(null, event.data);
        try { worker.postMessage({ type }, [channel.port2]); }
        catch (error) { finish(error); }
      });
    }

    async readStatus(worker) {
      if (!worker || this.disposed) return;
      try {
        const status = await this.request(worker, 'TTR_STATUS');
        this.state.status = status.ready ? 'ready' : 'error';
        if (this.state.version && status.availableVersion !== this.state.version) this.state.reloadPending = true;
        this.state.version ||= status.version;
        this.state.availableVersion = status.availableVersion;
        this.state.error = status.ready ? '' : 'cache';
      } catch {
        this.state.status = 'error';
        this.state.error = 'cache';
      }
      this.refresh();
    }

    async checkForUpdate() {
      if (!navigator.onLine || this.disposed || this.state.status === 'unsupported') return false;
      this.lastCheck = Date.now();
      if (!this.registration || (!this.registration.active && !this.registration.installing)) return this.connect();
      try {
        await this.registration.update();
        if (this.registration.active?.state === 'activated') await this.readStatus(this.registration.active);
        this.refresh();
        return true;
      } catch {
        // A failed update must not turn a working offline installation into an error screen.
        this.state.error = 'update';
        this.refresh();
        return false;
      }
    }

    async install() {
      if (this.state.installed) return 'installed';
      if (this.state.status === 'unsupported') return 'unavailable';
      if (!this.prompt) return 'manual';
      const prompt = this.prompt;
      this.prompt = null;
      this.refresh();
      try {
        const result = await prompt.prompt();
        const choice = result || await prompt.userChoice;
        return choice.outcome;
      } catch {
        this.state.error = 'install';
        this.refresh();
        return 'unavailable';
      }
    }

    async applyUpdate() {
      if (!this.canReload() || this.state.applying || this.disposed) return false;
      if (this.state.reloadPending) {
        this.reload();
        return true;
      }
      const worker = this.registration?.waiting;
      if (!worker) return false;
      this.state.applying = true;
      this.refresh();
      try {
        const result = await this.request(worker, 'TTR_APPLY_UPDATE');
        if (!result.accepted) throw new Error('Offline release is incomplete');
        return true;
      } catch {
        this.state.applying = false;
        this.state.error = 'update';
        this.refresh();
        return false;
      }
    }

    reload() {
      if (this.reloadRequested) return;
      this.reloadRequested = true;
      location.reload();
    }

    dispose() {
      this.disposed = true;
      this.events.abort();
    }
  }

  TTR.OfflineApp = OfflineApp;
})();
