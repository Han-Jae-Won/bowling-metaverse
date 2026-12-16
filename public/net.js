/* WebSocket 연결 도우미: 자동 재연결, 방 재입장, 서버 시계 맞추기 */
(function () {
  class Net {
    constructor({ role, room, name, game, onMessage, onStatus }) {
      this.role = role;
      this.game = game || null;
      this.offset = null;   // 서버 시각 - 내 시각(ms). 왕복이 가장 짧았던 핑 기준
      this.syncs = [];
      this.room = room || '';
      this.name = name || '';
      this.onMessage = onMessage || (() => {});
      this.onStatus = onStatus || (() => {});
      this.ws = null;
      this.retry = 0;
      this.closed = false;
      this.rtt = null;
    }

    connect() {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}/ws`);
      this.ws = ws;
      this.onStatus('connecting');
      ws.onopen = () => {
        this.retry = 0;
        this.onStatus('open');
        this.send({ type: 'hello', role: this.role, room: this.room, name: this.name, ...(this.game ? { game: this.game } : {}) });
        // 처음에 핑을 몇 번 빨리 보내 서버 시계를 맞춘다(야구 타격 타이밍용)
        for (let i = 1; i <= 6; i++) setTimeout(() => this.send({ type: 'ping', t: performance.now() }), i * 120);
        clearInterval(this.pinger);
        this.pinger = setInterval(() => this.send({ type: 'ping', t: performance.now() }), 5000);
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.type === 'welcome') this.room = msg.room;
        if (msg.type === 'pong' && msg.t != null) {
          const now = performance.now();
          this.rtt = Math.round(now - msg.t);
          if (msg.st != null) {
            this.syncs.push({ rtt: now - msg.t, offset: msg.st + (now - msg.t) / 2 - Date.now() });
            if (this.syncs.length > 12) this.syncs.shift();
            this.offset = this.syncs.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
          }
        }
        this.onMessage(msg);
      };
      ws.onclose = () => {
        clearInterval(this.pinger);
        this.onStatus('closed');
        if (this.closed) return;
        const delay = Math.min(5000, 500 * 2 ** this.retry++);
        setTimeout(() => this.connect(), delay);
      };
    }

    send(msg) {
      if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(msg)); return true; }
      return false;
    }

    /** 지금 서버 시각(ms). 시계를 아직 못 맞췄으면 내 시각 */
    serverNow() { return Date.now() + (this.offset || 0); }
    /** performance.now() 값 → 서버 시각 */
    toServer(perfT) { return this.serverNow() - (performance.now() - perfT); }
    /** 서버 시각 → performance.now() 기준 */
    toLocal(serverT) { return performance.now() + (serverT - this.serverNow()); }

    close() { this.closed = true; if (this.ws) this.ws.close(); }
  }
  window.Net = Net;
})();
