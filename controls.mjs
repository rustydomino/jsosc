const styles = new URL('./instruments.css', import.meta.url);

export class JsoscControls extends HTMLElement {
  #window;
  #time;
  #factor;
  #precision;
  #seconds = 0;
  #pending = 0;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <link rel="stylesheet" href="${styles}">
      <section class="controls" aria-label="Clock and display controls">
        <h2>Clock and display controls</h2>
        <div class="status">
          <span id="state"></span>
          <span id="time" aria-label="Experiment time"></span>
        </div>
        <div class="transport">
          <button id="toggle">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path class="pause" d="M6 4h4v16H6zM14 4h4v16h-4z"/>
              <path class="play" d="M6 4v16l14-8z"/>
            </svg>
            <span></span>
          </button>
          <button id="clear" title="Clear trace">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20l-5-5a2 2 0 0 1 0-3l9-9a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-8 8H8zm-1-12 9 9m-3 3h9"/></svg>
            Clear trace
          </button>
          <button id="reset" title="Restart the clock at zero">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6M3.5 10a8.5 8.5 0 1 1 1.7 7"/></svg>
            Reset time
          </button>
        </div>
        <fieldset>
          <legend>Display mode</legend>
          <div class="modes">
            <label><input type="radio" name="mode" value="scroll" checked><span>Scroll</span></label>
            <label><input type="radio" name="mode" value="sweep"><span>Sweep</span></label>
            <label><input type="radio" name="mode" value="overwrite"><span>Overwrite</span></label>
          </div>
        </fieldset>
        <label>Time window<select id="window"></select></label>
        <label>Speed<select id="speed">
          <option value="0.25">0.25×</option><option value="0.5">0.5×</option>
          <option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option>
        </select></label>
      </section>`;
    this.#time = root.querySelector('#time');
    this.#window = root.querySelector('#window');
    for (const button of root.querySelectorAll('button')) {
      button.addEventListener('click', () => this.dispatchEvent(new CustomEvent('command', { detail: button.id })));
    }
    root.addEventListener('change', event => {
      if (event.target.id === 'speed') {
        this.dispatchEvent(new CustomEvent('speedchange', { detail: +event.target.value }));
      } else {
        this.dispatchEvent(new CustomEvent('viewchange', { detail: this.view }));
      }
    });
  }

  configure({ windows, initialWindow = windows[0], mode = 'scroll', timeUnit = 's', timePrecision = 2 }) {
    this.#factor = timeUnit === 'ms' ? 1000 : 1;
    this.#precision = timePrecision;
    this.#window.replaceChildren(...windows.map(s => new Option(s * this.#factor + ' ' + timeUnit, s)));
    this.#window.value = initialWindow;
    for (const button of this.shadowRoot.querySelectorAll('input')) button.checked = button.value === mode;
    this.running = false;
    this.time = 0;
  }

  get view() {
    return { mode: this.shadowRoot.querySelector('input:checked').value, duration: +this.#window.value };
  }

  set running(value) {
    this.shadowRoot.querySelector('section').classList.toggle('paused', !value);
    this.shadowRoot.querySelector('#state').textContent = value ? 'Running' : 'Paused';
    this.shadowRoot.querySelector('#toggle span').textContent = value ? 'Pause' : 'Resume';
  }

  set time(seconds) {
    this.#seconds = seconds;
    if (this.#pending || !this.isConnected) return;
    this.#pending = requestAnimationFrame(() => {
      this.#pending = 0;
      const unit = this.#factor === 1000 ? ' ms' : ' s';
      this.#time.textContent = (this.#seconds * this.#factor).toFixed(this.#precision) + unit;
    });
  }

  connectedCallback() {
    if (this.#factor) this.time = this.#seconds;
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.#pending);
    this.#pending = 0;
  }
}

customElements.define('jsosc-controls', JsoscControls);
