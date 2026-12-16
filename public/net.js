/* WebSocket 연결 도우미: 자동 재연결, 방 재입장 */
(function () {
  class Net {
    constructor({ role, room, name, onMessage, onStatus }) {
      this.role = role;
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
        this.send({ type: 'hello', role: this.role, room: this.room, name: this.name });
        clearInterval(this.pinger);
        this.pinger = setInterval(() => this.send({ type: 'ping', t: performance.now() }), 5000);
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.type === 'welcome') this.room = msg.room;
        if (msg.type === 'pong' && msg.t != null) this.rtt = Math.round(performance.now() - msg.t);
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

    close() { this.closed = true; if (this.ws) this.ws.close(); }
  }
  window.Net = Net;
})();
