import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

const COLORS = { Port: '#3b82f6', Plant: '#22c55e', Customer: '#f59e0b', Product: '#94a3b8' };
const SIZE = { Port: 9, Plant: 7, Customer: 5, Product: 2 };
const HIGH = '#ef4444';
const RIPPLE = '#e879f9';

function predictColor(extra) {
  if (extra >= 3) return '#ef4444';
  if (extra >= 1) return '#f97316';
  if (extra >= 0.3) return '#facc15';
  return null;
}

export default function BigGraph() {
  const canvasRef = useRef(null);
  const modeRef = useRef('predict');
  const redrawRef = useRef(() => {});
  const [mode, setMode] = useState('predict');
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('Loading graph...');
  const [top, setTop] = useState([]);

  function changeMode(m) {
    modeRef.current = m;
    setMode(m);
    redrawRef.current();
  }

  useEffect(() => {
    let cancelled = false;
    let sim = null;

    Promise.all([
      fetch('/graph.json').then((r) => r.json()),
      fetch('/risk.json').then((r) => r.json()).catch(() => ({})),
      fetch('/predictions.json').then((r) => r.json()).catch(() => ({})),
    ])
      .then(([data, risk, pred]) => {
        if (cancelled) return;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        const width = (canvas.width = canvas.clientWidth);
        const height = (canvas.height = canvas.clientHeight);

        const nodes = data.nodes.map((d) => ({ ...d }));
        const links = data.links.map((d) => ({ ...d }));
        const riskOf = (id) => (risk[id] ? risk[id].risk : 0);
        const extraOf = (id) => (pred[id] ? pred[id].extra : 0);
        let transform = d3.zoomIdentity;

        setStatus(nodes.length + ' nodes, ' + links.length + ' links');
        setTop(
          Object.entries(pred)
            .sort((a, b) => b[1].extra - a[1].extra)
            .slice(0, 5)
            .map(([id, v]) => ({ id, extra: v.extra }))
        );

        const isHot = (n) =>
          modeRef.current === 'predict' ? extraOf(n.id) >= 0.3 : riskOf(n.id) > 0;
        const colourOf = (n) => {
          if (modeRef.current === 'predict') return predictColor(extraOf(n.id)) || COLORS[n.type];
          const rk = riskOf(n.id);
          return rk >= 0.6 ? HIGH : rk > 0 ? RIPPLE : COLORS[n.type];
        };

        sim = d3
          .forceSimulation(nodes)
          .force('link', d3.forceLink(links).id((d) => d.id).distance(30).strength(0.3))
          .force('charge', d3.forceManyBody().strength(-25))
          .force('center', d3.forceCenter(width / 2, height / 2))
          .force('collide', d3.forceCollide(4));

        function drawNode(n) {
          ctx.beginPath();
          ctx.fillStyle = colourOf(n);
          ctx.arc(n.x, n.y, SIZE[n.type] + (isHot(n) ? 3 : 0), 0, 2 * Math.PI);
          ctx.fill();
        }

        function draw() {
          ctx.save();
          ctx.clearRect(0, 0, width, height);
          ctx.translate(transform.x, transform.y);
          ctx.scale(transform.k, transform.k);

          ctx.strokeStyle = 'rgba(148,163,184,0.25)';
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          links.forEach((l) => {
            ctx.moveTo(l.source.x, l.source.y);
            ctx.lineTo(l.target.x, l.target.y);
          });
          ctx.stroke();

          nodes.filter((n) => !isHot(n)).forEach(drawNode);
          nodes.filter(isHot).forEach(drawNode);
          ctx.restore();
        }

        redrawRef.current = draw;
        sim.on('tick', draw);

        const zoom = d3
          .zoom()
          .scaleExtent([0.2, 8])
          .on('zoom', (e) => {
            transform = e.transform;
            draw();
          });
        d3.select(canvas).call(zoom);

        canvas.addEventListener('click', (e) => {
          const rect = canvas.getBoundingClientRect();
          const x = (e.clientX - rect.left - transform.x) / transform.k;
          const y = (e.clientY - rect.top - transform.y) / transform.k;
          const hit = sim.find(x, y, 12);
          if (!hit) {
            setSelected(null);
            return;
          }
          const connected = links.filter(
            (l) => l.source.id === hit.id || l.target.id === hit.id
          ).length;
          setSelected({
            id: hit.id,
            type: hit.type,
            connections: connected,
            risk: riskOf(hit.id),
            event: risk[hit.id] ? risk[hit.id].event : null,
            delay: pred[hit.id] ? pred[hit.id].delay : null,
            extra: extraOf(hit.id),
          });
        });
      })
      .catch(() => setStatus('Could not load graph.json'));

    return () => {
      cancelled = true;
      if (sim) sim.stop();
    };
  }, []);

  return (
    <div className="big">
      <div className="big-info">
        <b>{status}</b>
        <span className="modes">
          <button className={mode === 'predict' ? 'on' : ''} onClick={() => changeMode('predict')}>
            GNN prediction
          </button>
          <button className={mode === 'risk' ? 'on' : ''} onClick={() => changeMode('risk')}>
            News risk
          </button>
        </span>
        {mode === 'predict' ? (
          <>
            <span><i className="dot" style={{ background: '#ef4444' }} />3+ extra days</span>
            <span><i className="dot" style={{ background: '#f97316' }} />1 to 3 days</span>
            <span><i className="dot" style={{ background: '#facc15' }} />0.3 to 1 day</span>
          </>
        ) : (
          <>
            <span><i className="dot" style={{ background: HIGH }} />High risk</span>
            <span><i className="dot" style={{ background: RIPPLE }} />Ripple risk</span>
          </>
        )}
        {Object.keys(COLORS).map((t) => (
          <span key={t}>
            <i className="dot" style={{ background: COLORS[t] }} />
            {t}
          </span>
        ))}
      </div>
      <canvas ref={canvasRef} className="big-canvas" />
      {mode === 'predict' && top.length > 0 && (
        <div className="big-top">
          <b>Top predicted delays</b>
          {top.map((t) => (
            <div key={t.id}>{t.id}: +{t.extra} days</div>
          ))}
        </div>
      )}
      {selected && (
        <div className="big-detail" style={{ maxWidth: 300 }}>
          <div><b>{selected.id}</b></div>
          <div>Type: {selected.type}</div>
          <div>Connections: {selected.connections}</div>
          <div>News risk: {selected.risk}</div>
          {selected.delay !== null && <div>Predicted delay: {selected.delay} days (+{selected.extra})</div>}
          {selected.event && <div>News: {selected.event}</div>}
        </div>
      )}
    </div>
  );
}