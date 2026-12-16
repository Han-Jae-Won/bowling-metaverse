/* WebSocket 연결 도우미: 자동 재연결, 방 재입장, 안전한 방 나가기(leaveAndClose), 서버 시계 맞추기 */
(function () {
  function getProfileId() {
    let id = localStorage.getItem('bowl.profileId');
    if (!id) {
      id = 'u_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem('bowl.profileId', id);
    }
    return id;
  }
  window.getProfileId = getProfileId;

  class Net {
    constructor({ role, room, name, game, profileId, onMessage, onStatus }) {
      this.role = role;
      this.game = game || null;
      this.profileId = profileId || (role === 'controller' ? getProfileId() : null);
      this.offset = null;   // 서버 시각 - 내 시각(ms). 왕복이 가장 짧았던 핑 기준
      this.syncs = [];
      this.room = room || '';
      this.name = name || '';
      this.onMessage = onMessage || (() => {});
      this.onStatus = onStatus || (() => {});
      this.ws = null;
      this.retry = 0;
      this.retryTimer = null;
      this.pinger = null;
      this.closed = false;
      this.rtt = null;
      this._onLeft = null;
    }

    connect() {
      if (this.closed) return;
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws`);
      this.ws = ws;
      this.onStatus('connecting');
      ws.onopen = () => {
        if (this.closed) { ws.close(); return; }
        this.retry = 0;
        this.onStatus('open');
        this.send({
          type: 'hello', role: this.role, room: this.room, name: this.name,
          ...(this.game ? { game: this.game } : {}),
          ...(this.profileId ? { profileId: this.profileId } : {}),
        });
        for (let i = 1; i <= 6; i++) setTimeout(() => { if (!this.closed) this.send({ type: 'ping', t: performance.now() }); }, i * 120);
        clearInterval(this.pinger);
        this.pinger = setInterval(() => { if (!this.closed) this.send({ type: 'ping', t: performance.now() }); }, 5000);
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.type === 'welcome') this.room = msg.room;
        if (msg.type === 'left' && this._onLeft) {
          const fn = this._onLeft;
          this._onLeft = null;
          fn();
        }
        if (msg.type === 'pong' && msg.t != null) {
          const now = performance.now();
          this.rtt = Math.round(now - msg.t);
          if (msg.st != null) {
            this.syncs.push({ rtt: now - msg.t, offset: msg.st + (now - msg.t) / 2 - Date.now() });
            if (this.syncs.length > 12) this.syncs.shift();
            this.offset = this.syncs.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
          }
        }
        if (!this.closed) this.onMessage(msg);
      };
      ws.onclose = () => {
        clearInterval(this.pinger);
        this.onStatus('closed');
        if (this._onLeft) {
          const fn = this._onLeft;
          this._onLeft = null;
          fn();
        }
        if (this.closed) return;
        const delay = Math.min(5000, 500 * 2 ** this.retry++);
        this.retryTimer = setTimeout(() => this.connect(), delay);
      };
    }

    send(msg) {
      if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(msg)); return true; }
      return false;
    }

    /** 서버에 leave를 전송하고 left 응답(또는 짧은 타임아웃)을 기다린 뒤 소켓을 닫는다 */
    leaveAndClose(timeoutMs = 250) {
      this.closed = true;
      clearTimeout(this.retryTimer);
      clearInterval(this.pinger);
      const ws = this.ws;
      if (!ws || ws.readyState !== 1) {
        if (ws && ws.readyState === 0) try { ws.close(); } catch {}
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          this._onLeft = null;
          clearTimeout(timer);
          try { ws.close(); } catch {}
          resolve();
        };
        const timer = setTimeout(finish, timeoutMs);
        this._onLeft = finish;
        try { ws.send(JSON.stringify({ type: 'leave' })); } catch { finish(); }
      });
    }

    /** 지금 서버 시각(ms). 시계를 아직 못 맞췄으면 내 시각 */
    serverNow() { return Date.now() + (this.offset || 0); }
    /** performance.now() 값 → 서버 시각 */
    toServer(perfT) { return this.serverNow() - (performance.now() - perfT); }
    /** 서버 시각 → performance.now() 기준 */
    toLocal(serverT) { return performance.now() + (serverT - this.serverNow()); }

    close() {
      this.closed = true;
      clearTimeout(this.retryTimer);
      clearInterval(this.pinger);
      if (this.ws) { try { this.ws.close(); } catch {} }
    }
  }
  window.Net = Net;
})();
