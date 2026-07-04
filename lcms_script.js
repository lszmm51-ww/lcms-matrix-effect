// ===================================
// LC-MS 基质效应科普动画 - 核心脚本
// ===================================

var simCvs = document.getElementById('simCanvas');
var simCtx = simCvs.getContext('2d');
var msCvs = document.getElementById('msCanvas');
var msCtx = msCvs.getContext('2d');
var SW = simCvs.width, SH = simCvs.height;
var MW = msCvs.width, MH = msCvs.height;

var proteinConc = 0;
var saltConc = 0;
var flowRate = 0.5;
var currentPhase = 0;
var autoMode = false;
var autoPhaseTimer = 0;
var time = 0;

// UI元素引用
var proteinSlider = document.getElementById('proteinSlider');
var saltSlider = document.getElementById('saltSlider');
var flowSlider = document.getElementById('flowSlider');
var proteinVal = document.getElementById('proteinVal');
var saltVal = document.getElementById('saltVal');
var flowVal = document.getElementById('flowVal');
var statusBox = document.getElementById('statusBox');
var ptTitle = document.getElementById('ptTitle');
var ptDesc = document.getElementById('ptDesc');
var ionPct = document.getElementById('ionPct');
var sigPct = document.getElementById('sigPct');
var suppPct = document.getElementById('suppPct');
var ionMeter = document.getElementById('ionMeter');
var sigMeter = document.getElementById('sigMeter');
var suppMeter = document.getElementById('suppMeter');

// ESI源几何参数
var NEEDLE_TIP_X = 160;
var NEEDLE_Y = SH / 2;
var CAP_X = SW - 60;

// ===================================
// 粒子类
// ===================================
function Particle(type, x, y) {
  this.type = type;
  this.x = x; this.y = y;
  this.vx = 0; this.vy = 0;
  this.radius = type === 'analyte' ? 5 : type === 'protein' ? 16 + Math.random()*6 : 3.5;
  this.life = 1;
  this.ionized = false;
  this.suppressed = false;
  this.adduct = false;
  this.angle = Math.random() * Math.PI * 2;
  this.wobble = 0.5 + Math.random() * 1.5;
  this.phase = 0; // 0=in droplet, 2=gas, 3=entering capillary
}

var particles = [];
var analyteIons = [];
var analyteIonsAdduct = [];

// ===================================
// 液滴类
// ===================================
function Droplet(x, y, r) {
  this.x = x; this.y = y;
  this.radius = r;
  this.shrinkRate = 0.15 + Math.random() * 0.1;
  this.vx = 1.2 + Math.random() * 0.8;
  this.vy = (Math.random() - 0.5) * 0.6;
  this.life = 1;
  this.hasSpawned = false;
}

var droplets = [];
var dropletTimer = 0;

// ===================================
// 计算基质抑制效应
// ===================================
function getSuppression() {
  var pS = proteinConc * 0.55;
  var sS = saltConc * 0.40;
  var syn = proteinConc * saltConc * 0.15;
  return Math.min(0.92, pS + sS + syn);
}

function getIonEff() {
  return Math.max(0.08, 1 - getSuppression());
}

function getAdductRatio() {
  return saltConc * 0.35;
}

// ===================================
// 生成液滴与粒子
// ===================================
function spawnDroplet() {
  var r = 22 + Math.random() * 12;
  var x = NEEDLE_TIP_X + 10;
  var y = NEEDLE_Y + (Math.random() - 0.5) * 40;
  var d = new Droplet(x, y, r);
  droplets.push(d);

  // 分析物粒子
  var aCount = 2 + Math.floor(Math.random() * 2);
  for (var i = 0; i < aCount; i++) {
    var a = Math.random() * Math.PI * 2;
    var dist = Math.random() * (r - 6);
    var p = new Particle('analyte', x + Math.cos(a)*dist, y + Math.sin(a)*dist);
    p.vx = d.vx * 0.8;
    p.vy = d.vy * 0.5;
    particles.push(p);
  }

  // 蛋白质粒子
  if (proteinConc > 0.05) {
    var pCnt = Math.floor(proteinConc * 4) + (Math.random() < proteinConc ? 1 : 0);
    for (var i = 0; i < pCnt; i++) {
      var a = Math.random() * Math.PI * 2;
      var dist = Math.random() * (r - 18);
      var p = new Particle('protein', x + Math.cos(a)*dist, y + Math.sin(a)*dist);
      p.vx = d.vx * 0.6;
      p.vy = d.vy * 0.3;
      particles.push(p);
    }
  }

  // 盐离子
  if (saltConc > 0.05) {
    var sCnt = Math.floor(saltConc * 8) + Math.floor(Math.random() * saltConc * 3);
    for (var i = 0; i < sCnt; i++) {
      var a = Math.random() * Math.PI * 2;
      var dist = Math.random() * (r - 4);
      var p = new Particle(i % 2 === 0 ? 'na' : 'cl', x + Math.cos(a)*dist, y + Math.sin(a)*dist);
      p.vx = d.vx * 0.7;
      p.vy = d.vy * 0.4;
      particles.push(p);
    }
  }
}

// ===================================
// 物理更新
// ===================================
function updatePhysics(dt) {
  time += dt;

  // 生成液滴
  dropletTimer += dt;
  var spawnInt = 0.5 / (flowRate * 0.8 + 0.3);
  if (dropletTimer > spawnInt) {
    dropletTimer = 0;
    spawnDroplet();
  }

  var ionEff = getIonEff();
  var adductR = getAdductRatio();

  // 更新液滴
  for (var i = droplets.length - 1; i >= 0; i--) {
    var d = droplets[i];
    d.x += d.vx * dt * 60;
    d.y += d.vy * dt * 60;
    d.radius -= d.shrinkRate * dt * 60 * flowRate;

    if (d.radius < 8 && !d.hasSpawned) {
      d.hasSpawned = true;
      for (var j = 0; j < 2; j++) {
        var child = new Droplet(d.x + 20, d.y + (j-0.5)*15, 5);
        child.shrinkRate = 0.5;
        droplets.push(child);
      }
    }

    if (d.radius < 3 || d.x > CAP_X) {
      d.life = 0;
    }
  }

  // 更新粒子
  for (var i = particles.length - 1; i >= 0; i--) {
    var p = particles[i];
    if (p.life <= 0) continue;

    if (p.type === 'analyte') {
      p.angle += p.wobble * dt;

      if (p.phase === 0) {
        // 液滴内运动
        p.vx += (Math.random() - 0.5) * 1.5;
        p.vy += (Math.random() - 0.5) * 1.5;
        p.vx *= 0.92; p.vy *= 0.92;
        p.x += p.vx * dt * 30;
        p.y += p.vy * dt * 30;

        // 蛋白质排斥分析物
        for (var j = 0; j < particles.length; j++) {
          var q = particles[j];
          if (q.type !== 'protein' || q.life <= 0) continue;
          var dx = p.x - q.x, dy = p.y - q.y;
          var dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < q.radius + p.radius + 20 && dist > 0) {
            var f = proteinConc * 0.6 / Math.max(dist, 5);
            p.vx -= (dx/dist) * f;
            p.vy -= (dy/dist) * f;
          }
        }

        // 判断电离：找附近蒸发的液滴
        var nearD = null;
        for (var j = 0; j < droplets.length; j++) {
          var d = droplets[j];
          if (d.life > 0 && Math.hypot(p.x - d.x, p.y - d.y) < d.radius + 10) {
            nearD = d;
            break;
          }
        }

        if (nearD && nearD.radius < 12) {
          if (Math.random() < ionEff) {
            p.ionized = true;
            p.phase = 2;
            p.vx = 2 + Math.random() * 1.5;
            p.vy = (Math.random() - 0.5) * 1.5;
            if (Math.random() < adductR) {
              p.adduct = true;
              analyteIonsAdduct.push({time: time});
            } else {
              analyteIons.push({time: time});
            }
          } else {
            p.suppressed = true;
            p.phase = 2;
            p.vx = 0.3;
            p.vy = (Math.random() - 0.5) * 3;
            p.life = 0.5;
          }
        }

        p.x = Math.max(30, Math.min(CAP_X + 20, p.x));
        p.y = Math.max(30, Math.min(SH - 30, p.y));
      }
      else if (p.phase === 2) {
        if (p.ionized) {
          var dx = CAP_X - p.x, dy = NEEDLE_Y - p.y;
          var dist = Math.sqrt(dx*dx + dy*dy);
          p.vx += (dx / dist) * 0.8;
          p.vy += (dy / dist) * 0.4;
          p.vx *= 0.95; p.vy *= 0.95;
          p.x += p.vx * dt * 60;
          p.y += p.vy * dt * 60;
          if (p.x > CAP_X - 10) p.phase = 3;
        } else {
          p.life -= dt * 1.5;
          p.x += p.vx * dt * 30;
          p.y += p.vy * dt * 30;
        }
      }
      else if (p.phase === 3) {
        p.vx = 4;
        p.x += p.vx * dt * 60;
        p.life -= dt * 2;
      }
    }
    else if (p.type === 'protein') {
      p.angle += p.wobble * dt * 0.3;
      p.vx += (Math.random() - 0.5) * 0.5;
      p.vy += (Math.random() - 0.5) * 0.5;
      p.vx *= 0.9; p.vy *= 0.9;
      p.x += p.vx * dt * 20;
      p.y += p.vy * dt * 20;
      if (p.x > 600) {
        p.vy += (Math.random() > 0.5 ? 1 : -1) * 0.3;
        p.life -= dt * 0.5;
      }
    }
    else {
      // Na+ / Cl-
      p.angle += p.wobble * dt;
      p.vx += (Math.random() - 0.5) * 2;
      p.vy += (Math.random() - 0.5) * 2;
      p.vx *= 0.88; p.vy *= 0.88;
      p.x += p.vx * dt * 25;
      p.y += p.vy * dt * 25;
      if (p.x > CAP_X - 50) p.life -= dt * 0.8;
    }
  }

  // 清理
  droplets = droplets.filter(function(d) { return d.life > 0; });
  particles = particles.filter(function(p) { return p.life > 0; });

  // 限制粒子数量防止卡顿
  if (particles.length > 300) {
    particles.splice(0, particles.length - 300);
  }
  if (droplets.length > 30) {
    droplets.splice(0, droplets.length - 30);
  }

  var cutoff = time - 4;
  analyteIons = analyteIons.filter(function(e) { return e.time > cutoff; });
  analyteIonsAdduct = analyteIonsAdduct.filter(function(e) { return e.time > cutoff; });
}

// ===================================
// 绘制ESI模拟画面
// ===================================
function drawSim() {
  simCtx.clearRect(0, 0, SW, SH);

  // 背景
  var bg = simCtx.createLinearGradient(0, 0, SW, 0);
  bg.addColorStop(0, '#060b1a');
  bg.addColorStop(0.5, '#0a1230');
  bg.addColorStop(1, '#060b1a');
  simCtx.fillStyle = bg;
  simCtx.fillRect(0, 0, SW, SH);

  // 区域标签
  simCtx.fillStyle = 'rgba(255,255,255,0.12)';
  simCtx.font = '11px Microsoft YaHei';
  simCtx.textAlign = 'center';
  simCtx.fillText('ESI 喷针', 80, 28);
  simCtx.fillText('带电液滴蒸发区', 430, 28);
  simCtx.fillText('毛细管入口', SW - 60, 28);

  // 区域分隔虚线
  simCtx.strokeStyle = 'rgba(79,195,247,0.08)';
  simCtx.setLineDash([4,6]);
  simCtx.beginPath();
  simCtx.moveTo(350, 35); simCtx.lineTo(350, SH - 20);
  simCtx.moveTo(650, 35); simCtx.lineTo(650, SH - 20);
  simCtx.stroke();
  simCtx.setLineDash([]);

  // 电场线
  drawElectricField();

  // 液滴
  for (var i = 0; i < droplets.length; i++) {
    var d = droplets[i];
    if (d.life <= 0) continue;
    var alpha = Math.min(1, d.life) * 0.3;
    simCtx.fillStyle = 'rgba(79,195,247,' + (alpha*0.4) + ')';
    simCtx.beginPath();
    simCtx.arc(d.x, d.y, d.radius, 0, Math.PI*2);
    simCtx.fill();

    simCtx.strokeStyle = 'rgba(79,195,247,' + (alpha*0.8) + ')';
    simCtx.lineWidth = 1;
    simCtx.beginPath();
    simCtx.arc(d.x, d.y, d.radius, 0, Math.PI*2);
    simCtx.stroke();

    // 电荷标记
    if (d.radius > 10) {
      var chCnt = Math.floor(d.radius / 5);
      for (var j = 0; j < chCnt; j++) {
        var a = (j / chCnt) * Math.PI * 2 + time * 0.5;
        var cx = d.x + Math.cos(a) * (d.radius - 3);
        var cy = d.y + Math.sin(a) * (d.radius - 3);
        simCtx.fillStyle = 'rgba(100,200,255,' + (alpha*1.5) + ')';
        simCtx.font = '7px Arial';
        simCtx.textAlign = 'center';
        simCtx.textBaseline = 'middle';
        simCtx.fillText('+', cx, cy);
      }
    }
  }

  // 粒子
  for (var i = 0; i < particles.length; i++) {
    var p = particles[i];
    if (p.life <= 0) continue;
    var alpha = Math.min(1, p.life);

    if (p.type === 'analyte') {
      if (p.ionized) {
        simCtx.fillStyle = 'rgba(105,240,174,' + (alpha*0.3) + ')';
        simCtx.beginPath(); simCtx.arc(p.x, p.y, 12, 0, Math.PI*2); simCtx.fill();
        simCtx.fillStyle = 'rgba(0,200,83,' + alpha + ')';
        simCtx.beginPath(); simCtx.arc(p.x, p.y, p.radius, 0, Math.PI*2); simCtx.fill();

        if (p.adduct) {
          simCtx.fillStyle = 'rgba(255,167,38,' + (alpha*0.9) + ')';
          simCtx.font = 'bold 7px Arial';
          simCtx.textAlign = 'center'; simCtx.textBaseline = 'middle';
          simCtx.fillText('Na', p.x, p.y);
        }
      } else if (p.suppressed) {
        simCtx.fillStyle = 'rgba(120,120,120,' + (alpha*0.5) + ')';
        simCtx.beginPath(); simCtx.arc(p.x, p.y, p.radius, 0, Math.PI*2); simCtx.fill();

        simCtx.strokeStyle = 'rgba(239,83,80,' + (alpha*0.6) + ')';
        simCtx.lineWidth = 1.5;
        simCtx.beginPath();
        simCtx.moveTo(p.x-3, p.y-3); simCtx.lineTo(p.x+3, p.y+3);
        simCtx.moveTo(p.x+3, p.y-3); simCtx.lineTo(p.x-3, p.y+3);
        simCtx.stroke();
      } else {
        simCtx.fillStyle = 'rgba(0,200,83,' + alpha + ')';
        simCtx.beginPath(); simCtx.arc(p.x, p.y, p.radius, 0, Math.PI*2); simCtx.fill();
      }
    }
    else if (p.type === 'protein') {
      simCtx.fillStyle = 'rgba(197,108,240,' + (alpha*0.15) + ')';
      simCtx.beginPath(); simCtx.arc(p.x, p.y, p.radius + 6, 0, Math.PI*2); simCtx.fill();
      simCtx.fillStyle = 'rgba(197,108,240,' + alpha + ')';
      simCtx.beginPath(); simCtx.arc(p.x, p.y, p.radius, 0, Math.PI*2); simCtx.fill();
      simCtx.fillStyle = 'rgba(255,255,255,' + (alpha*0.2) + ')';
      simCtx.beginPath(); simCtx.arc(p.x-4, p.y-5, p.radius*0.3, 0, Math.PI*2); simCtx.fill();
    }
    else {
      var isNa = p.type === 'na';
      simCtx.fillStyle = isNa ? 'rgba(33,150,243,' + (alpha*0.15) + ')' : 'rgba(76,175,80,' + (alpha*0.15) + ')';
      simCtx.beginPath(); simCtx.arc(p.x, p.y, 8, 0, Math.PI*2); simCtx.fill();
      simCtx.fillStyle = isNa ? 'rgba(33,150,243,' + alpha + ')' : 'rgba(76,175,80,' + alpha + ')';
      simCtx.beginPath(); simCtx.arc(p.x, p.y, p.radius, 0, Math.PI*2); simCtx.fill();
      simCtx.fillStyle = 'rgba(255,255,255,' + (alpha*0.7) + ')';
      simCtx.font = 'bold 6px Arial';
      simCtx.textAlign = 'center'; simCtx.textBaseline = 'middle';
      simCtx.fillText(isNa ? '+' : '\u2212', p.x, p.y);
    }
  }

  // 喷针
  drawNeedle();
  // 毛细管
  drawCapillary();
  // 标注
  drawAnnotations();
}

function drawNeedle() {
  simCtx.save();
  var ngrd = simCtx.createLinearGradient(0, NEEDLE_Y-25, 0, NEEDLE_Y+25);
  ngrd.addColorStop(0, '#5a6380');
  ngrd.addColorStop(0.3, '#8a94b0');
  ngrd.addColorStop(0.5, '#b0b8cc');
  ngrd.addColorStop(0.7, '#8a94b0');
  ngrd.addColorStop(1, '#5a6380');

  simCtx.fillStyle = ngrd;
  simCtx.beginPath();
  simCtx.moveTo(0, NEEDLE_Y - 25);
  simCtx.lineTo(120, NEEDLE_Y - 25);
  simCtx.lineTo(NEEDLE_TIP_X + 5, NEEDLE_Y - 8);
  simCtx.lineTo(NEEDLE_TIP_X + 5, NEEDLE_Y + 8);
  simCtx.lineTo(120, NEEDLE_Y + 25);
  simCtx.lineTo(0, NEEDLE_Y + 25);
  simCtx.closePath();
  simCtx.fill();

  // 针尖
  simCtx.fillStyle = '#5a6380';
  simCtx.beginPath();
  simCtx.moveTo(NEEDLE_TIP_X + 5, NEEDLE_Y - 4);
  simCtx.lineTo(NEEDLE_TIP_X + 18, NEEDLE_Y);
  simCtx.lineTo(NEEDLE_TIP_X + 5, NEEDLE_Y + 4);
  simCtx.closePath();
  simCtx.fill();

  // 喷雾锥形
  simCtx.strokeStyle = 'rgba(79,195,247,0.08)';
  simCtx.lineWidth = 1;
  simCtx.beginPath();
  simCtx.moveTo(NEEDLE_TIP_X + 18, NEEDLE_Y);
  simCtx.lineTo(350, NEEDLE_Y - 80);
  simCtx.moveTo(NEEDLE_TIP_X + 18, NEEDLE_Y);
  simCtx.lineTo(350, NEEDLE_Y + 80);
  simCtx.stroke();

  // HV标记
  simCtx.fillStyle = 'rgba(239,83,80,0.7)';
  simCtx.font = 'bold 11px Microsoft YaHei';
  simCtx.textAlign = 'center';
  simCtx.fillText('HV +3.5kV', 60, NEEDLE_Y + 4);

  simCtx.restore();
}

function drawCapillary() {
  simCtx.save();
  var cx = CAP_X, cw = 50, ch = 30;

  var capGrd = simCtx.createLinearGradient(cx, NEEDLE_Y-ch, cx, NEEDLE_Y+ch);
  capGrd.addColorStop(0, '#4a5270');
  capGrd.addColorStop(0.5, '#9aa4bc');
  capGrd.addColorStop(1, '#4a5270');
  simCtx.fillStyle = capGrd;
  simCtx.fillRect(cx, NEEDLE_Y - ch, cw, ch * 2);

  // 喇叭口
  simCtx.fillStyle = '#5a6380';
  simCtx.beginPath();
  simCtx.moveTo(cx - 15, NEEDLE_Y - ch - 10);
  simCtx.lineTo(cx, NEEDLE_Y - ch);
  simCtx.lineTo(cx, NEEDLE_Y + ch);
  simCtx.lineTo(cx - 15, NEEDLE_Y + ch + 10);
  simCtx.closePath();
  simCtx.fill();

  // 内通道
  simCtx.fillStyle = '#1a2040';
  simCtx.fillRect(cx + 2, NEEDLE_Y - 5, cw - 4, 10);
  simCtx.restore();
}

function drawElectricField() {
  simCtx.strokeStyle = 'rgba(239,83,80,0.04)';
  simCtx.lineWidth = 1;
  for (var i = -3; i <= 3; i++) {
    var sy = NEEDLE_Y + i * 18;
    var ey = NEEDLE_Y + i * 6;
    simCtx.beginPath();
    simCtx.moveTo(NEEDLE_TIP_X + 20, sy);
    simCtx.bezierCurveTo(350 + i*15, sy, 550 + i*5, ey, CAP_X - 15, ey);
    simCtx.stroke();
  }
}

function drawAnnotations() {
  var supp = getSuppression();

  if (proteinConc > 0.2) {
    var found = null;
    for (var i = 0; i < particles.length; i++) {
      if (particles[i].type === 'protein' && particles[i].life > 0) { found = particles[i]; break; }
    }
    if (found) {
      var a = Math.min(0.7, proteinConc);
      simCtx.fillStyle = 'rgba(206,147,216,' + a + ')';
      simCtx.font = '10px Microsoft YaHei';
      simCtx.textAlign = 'left';
      simCtx.fillText('\u86CB\u767D\u7ADE\u4E89\u6DB2\u6EF4\u8868\u9762', found.x + 20, found.y - 5);
      simCtx.fillText('\u2193 \u963B\u6321\u5206\u6790\u7269\u83B7\u7535', found.x + 20, found.y + 8);
    }
  }

  if (saltConc > 0.2) {
    var foundA = null, foundS = null;
    for (var i = 0; i < particles.length; i++) {
      if (!foundA && particles[i].type === 'analyte' && particles[i].adduct && particles[i].life > 0) foundA = particles[i];
      if (!foundS && particles[i].type === 'analyte' && particles[i].suppressed && particles[i].life > 0) foundS = particles[i];
    }
    if (foundA) {
      simCtx.fillStyle = 'rgba(255,167,38,' + Math.min(0.7, saltConc) + ')';
      simCtx.font = '10px Microsoft YaHei';
      simCtx.textAlign = 'left';
      simCtx.fillText('[M+Na]\u207A \u52A0\u5408\u7269', foundA.x + 8, foundA.y - 10);
    }
    if (foundS) {
      simCtx.fillStyle = 'rgba(239,83,80,' + Math.min(0.6, supp) + ')';
      simCtx.font = '10px Microsoft YaHei';
      simCtx.textAlign = 'left';
      simCtx.fillText('\u79BB\u5B50\u6291\u5236\u00D7', foundS.x + 8, foundS.y + 3);
    }
  }
}

// ===================================
// 绘制质谱图
// ===================================
function drawMassSpectrum() {
  msCtx.clearRect(0, 0, MW, MH);
  msCtx.fillStyle = '#080d22';
  msCtx.fillRect(0, 0, MW, MH);

  var padL = 60, padR = 20, padT = 15, padB = 35;
  var plotW = MW - padL - padR;
  var plotH = MH - padT - padB;

  // 坐标轴
  msCtx.strokeStyle = 'rgba(255,255,255,0.15)';
  msCtx.lineWidth = 1;
  msCtx.beginPath();
  msCtx.moveTo(padL, padT);
  msCtx.lineTo(padL, padT + plotH);
  msCtx.lineTo(padL + plotW, padT + plotH);
  msCtx.stroke();

  // 轴标签
  msCtx.fillStyle = 'rgba(255,255,255,0.4)';
  msCtx.font = '10px Microsoft YaHei';
  msCtx.textAlign = 'center';
  msCtx.fillText('m/z', padL + plotW/2, MH - 5);

  msCtx.save();
  msCtx.translate(15, padT + plotH/2);
  msCtx.rotate(-Math.PI/2);
  msCtx.fillText('\u76F8\u5BF9\u4E30\u5EA6', 0, 0);
  msCtx.restore();

  var mzMin = 100, mzMax = 500;
  function mzToX(mz) { return padL + ((mz - mzMin) / (mzMax - mzMin)) * plotW; }
  function intToY(intensity) { return padT + plotH - intensity * plotH; }

  // m/z刻度
  msCtx.fillStyle = 'rgba(255,255,255,0.3)';
  msCtx.font = '9px Arial';
  msCtx.textAlign = 'center';
  for (var m = 100; m <= 500; m += 50) {
    var x = mzToX(m);
    msCtx.fillText(m.toString(), x, padT + plotH + 14);
    msCtx.strokeStyle = 'rgba(255,255,255,0.04)';
    msCtx.beginPath(); msCtx.moveTo(x, padT); msCtx.lineTo(x, padT + plotH); msCtx.stroke();
  }

  // 丰度刻度
  msCtx.textAlign = 'right';
  for (var i = 0; i <= 100; i += 25) {
    var y = intToY(i/100);
    msCtx.fillText(i + '%', padL - 5, y + 3);
  }

  var ionEff = getIonEff();
  var adductR = getAdductRatio();

  // [M+H]+ = 300.1
  var mainInt = ionEff * (1 - adductR);
  var mainX = mzToX(300.1);

  // [M+Na]+ = 322.1
  var adductInt = ionEff * adductR;
  var adductX = mzToX(322.1);

  // 基线噪声
  msCtx.strokeStyle = 'rgba(79,195,247,0.06)';
  msCtx.lineWidth = 0.5;
  msCtx.beginPath();
  for (var x = padL; x < padL + plotW; x += 2) {
    var noise = 0.01 + Math.random() * 0.015 * (1 + saltConc * 2);
    var y = intToY(noise);
    if (x === padL) msCtx.moveTo(x, y);
    else msCtx.lineTo(x, y);
  }
  msCtx.stroke();

  // 盐簇噪声峰
  if (saltConc > 0.1) {
    var nPeaks = Math.floor(saltConc * 8);
    for (var i = 0; i < nPeaks; i++) {
      var mz = 180 + i * 12 + Math.random() * 5;
      var x = mzToX(mz);
      var h = saltConc * (0.03 + Math.random() * 0.06);
      var y = intToY(h);
      var baseY = intToY(0);
      msCtx.strokeStyle = 'rgba(255,167,38,0.35)';
      msCtx.lineWidth = 1.5;
      msCtx.beginPath(); msCtx.moveTo(x, baseY); msCtx.lineTo(x, y); msCtx.stroke();
    }
  }

  // 主峰 [M+H]+
  drawPeak(mainX, intToY(0), intToY(mainInt), '#69f0ae', 'rgba(105,240,174,0.3)', mainInt);

  // 加合物峰 [M+Na]+
  if (adductR > 0.02) {
    drawPeak(adductX, intToY(0), intToY(adductInt), '#ffa726', 'rgba(255,167,38,0.3)', adductInt);
  }

  // 峰标注
  msCtx.fillStyle = 'rgba(105,240,174,0.7)';
  msCtx.font = '10px Microsoft YaHei';
  msCtx.textAlign = 'center';
  msCtx.fillText('[M+H]\u207A', mainX, padT + plotH + 28);

  if (adductR > 0.02) {
    msCtx.fillStyle = 'rgba(255,167,38,0.7)';
    msCtx.fillText('[M+Na]\u207A', adductX, padT + plotH + 28);
  }

  // 离子计数
  var recentCnt = 0, recentAddCnt = 0;
  for (var i = 0; i < analyteIons.length; i++) { if (analyteIons[i].time > time - 2) recentCnt++; }
  for (var i = 0; i < analyteIonsAdduct.length; i++) { if (analyteIonsAdduct[i].time > time - 2) recentAddCnt++; }

  msCtx.fillStyle = 'rgba(105,240,174,0.5)';
  msCtx.font = '10px Microsoft YaHei';
  msCtx.textAlign = 'right';
  msCtx.fillText('[M+H]\u207A \u79BB\u5B50\u8BA1\u6570: ' + recentCnt, MW - padR, padT + 12);

  if (adductR > 0.02) {
    msCtx.fillStyle = 'rgba(255,167,38,0.5)';
    msCtx.fillText('[M+Na]\u207A \u79BB\u5B50\u8BA1\u6570: ' + recentAddCnt, MW - padR, padT + 26);
  }
}

function drawPeak(x, baseY, topY, color, glowColor, intensity) {
  if (intensity < 0.01) return;
  var glow = msCtx.createLinearGradient(x, baseY, x, topY);
  glow.addColorStop(0, 'rgba(0,0,0,0)');
  glow.addColorStop(1, glowColor);
  msCtx.fillStyle = glow;
  msCtx.fillRect(x - 8, topY, 16, baseY - topY);

  msCtx.strokeStyle = color;
  msCtx.lineWidth = 2;
  msCtx.beginPath(); msCtx.moveTo(x, baseY); msCtx.lineTo(x, topY); msCtx.stroke();

  msCtx.fillStyle = color;
  msCtx.beginPath(); msCtx.arc(x, topY, 3, 0, Math.PI*2); msCtx.fill();

  if (intensity > 0.05) {
    msCtx.fillStyle = color;
    msCtx.font = '9px Arial';
    msCtx.textAlign = 'center';
    msCtx.fillText(Math.round(intensity * 100) + '%', x, topY - 6);
  }
}

// ===================================
// UI 更新
// ===================================
function updateUI() {
  proteinConc = proteinSlider.value / 100;
  saltConc = saltSlider.value / 100;
  flowRate = flowSlider.value / 100;

  proteinVal.textContent = Math.round(proteinConc * 100);
  saltVal.textContent = Math.round(saltConc * 100);
  flowVal.textContent = Math.round(flowRate * 100);

  var supp = getSuppression();
  var ionEff = getIonEff();
  var sigEff = ionEff * (1 - getAdductRatio() * 0.3);

  ionPct.textContent = Math.round(ionEff * 100) + '%';
  sigPct.textContent = Math.round(sigEff * 100) + '%';
  suppPct.textContent = Math.round(supp * 100) + '%';

  ionMeter.style.width = (ionEff * 100) + '%';
  sigMeter.style.width = (sigEff * 100) + '%';
  suppMeter.style.width = (supp * 100) + '%';

  if (proteinConc < 0.1 && saltConc < 0.1) {
    statusBox.className = 'status-box clean';
    ptTitle.textContent = '\u7EAF\u6807\u54C1\u7535\u79BB';
    ptDesc.textContent = '\u5206\u6790\u7269\u5728ESI\u6E90\u4E2D\u9AD8\u6548\u7535\u79BB\uFF0C\u79BB\u5B50\u4F20\u8F93\u901A\u7545\uFF0C\u8D28\u8C31\u4FE1\u53F7\u5F3A\u3002[M+H]\u207A\u5CF0\u4E30\u5EA6\u6700\u9AD8\u3002';
    ionMeter.style.background = '#4fc3f7';
    sigMeter.style.background = '#69f0ae';
  } else if (proteinConc >= 0.1 && saltConc < 0.1) {
    statusBox.className = 'status-box protein';
    ptTitle.textContent = '\u86CB\u767D\u8D28\u79BB\u5B50\u6291\u5236';
    ptDesc.textContent = '\u5927\u5206\u5B50\u86CB\u767D\u8D28\u5360\u636E\u6DB2\u6EF4\u8868\u9762\uFF0C\u963B\u6321\u5206\u6790\u7269\u5230\u8FBE\u8868\u9762\u83B7\u7535\uFF1B\u86CB\u767D\u8D28\u672C\u8EAB\u7ADE\u4E89\u7535\u8377\uFF0C\u964D\u4F4E\u5206\u6790\u7269\u7535\u79BB\u6548\u7387\uFF0C\u4FE1\u53F7\u964D\u4F4E\u3002';
    ionMeter.style.background = 'linear-gradient(90deg,#4fc3f7,#ce93d8)';
    sigMeter.style.background = 'linear-gradient(90deg,#69f0ae,#ce93d8)';
  } else if (proteinConc < 0.1 && saltConc >= 0.1) {
    statusBox.className = 'status-box salt';
    ptTitle.textContent = '\u76D0\u79BB\u5B50\u6291\u5236 + \u52A0\u5408\u7269';
    ptDesc.textContent = '\u76D0\u79BB\u5B50\u4F18\u5148\u5360\u636E\u6DB2\u6EF4\u8868\u9762\u7535\u8377\uFF0C\u6291\u5236\u5206\u6790\u7269\u7535\u79BB\uFF1B\u540C\u65F6\u5F62\u6210[M+Na]\u207A\u52A0\u5408\u7269\uFF0C\u5206\u6563\u4FE1\u53F7\u5F3A\u5EA6\uFF0C\u76D0\u7C07\u79BB\u5B50\u589E\u52A0\u5316\u5B66\u566A\u58F0\u3002';
    ionMeter.style.background = 'linear-gradient(90deg,#4fc3f7,#ffa726)';
    sigMeter.style.background = 'linear-gradient(90deg,#69f0ae,#ffa726)';
  } else {
    statusBox.className = 'status-box both';
    ptTitle.textContent = '\u4E25\u91CD\u57FA\u8D28\u6548\u5E94';
    ptDesc.textContent = '\u86CB\u767D\u8D28\u548C\u76D0\u534F\u540C\u6291\u5236\uFF0C\u79BB\u5B50\u5316\u6548\u7387\u5927\u5E45\u4E0B\u964D\u3002\u86CB\u767D\u7ADE\u4E89\u8868\u9762 + \u76D0\u7ADE\u4E89\u7535\u8377 + \u52A0\u5408\u7269\u5206\u6563 + \u76D0\u7C07\u566A\u58F0\uFF0C\u4FE1\u53F7\u4E25\u91CD\u8870\u51CF\u3002';
    ionMeter.style.background = 'linear-gradient(90deg,#4fc3f7,#ef5350)';
    sigMeter.style.background = 'linear-gradient(90deg,#69f0ae,#ef5350)';
  }
  suppMeter.style.background = 'linear-gradient(90deg,#ffa726,#ef5350)';

  document.querySelectorAll('.phase-tab').forEach(function(tab, idx) {
    tab.classList.toggle('active', idx === currentPhase);
  });
}

// ===================================
// 阶段切换
// ===================================
function setPhase(phase) {
  currentPhase = phase;
  switch(phase) {
    case 0: proteinSlider.value = 0; saltSlider.value = 0; break;
    case 1: proteinSlider.value = 60; saltSlider.value = 0; break;
    case 2: proteinSlider.value = 0; saltSlider.value = 70; break;
    case 3: proteinSlider.value = 60; saltSlider.value = 70; break;
  }
  updateUI();
}

// ===================================
// 事件绑定
// ===================================
document.querySelectorAll('.phase-tab').forEach(function(tab) {
  tab.addEventListener('click', function() {
    autoMode = false;
    document.getElementById('btnAuto').textContent = '\u25B6 \u81EA\u52A8\u64AD\u653E';
    document.getElementById('btnAuto').classList.remove('active');
    setPhase(parseInt(tab.dataset.phase));
  });
});

document.getElementById('btnAuto').addEventListener('click', function() {
  autoMode = !autoMode;
  this.textContent = autoMode ? '\u23F8 \u6682\u505C' : '\u25B6 \u81EA\u52A8\u64AD\u653E';
  this.classList.toggle('active', autoMode);
  if (autoMode) { autoPhaseTimer = 0; currentPhase = 0; setPhase(0); }
});

document.getElementById('btnReset').addEventListener('click', function() {
  autoMode = false;
  document.getElementById('btnAuto').textContent = '\u25B6 \u81EA\u52A8\u64AD\u653E';
  document.getElementById('btnAuto').classList.remove('active');
  particles = [];
  analyteIons = [];
  analyteIonsAdduct = [];
  droplets = [];
  setPhase(0);
});

proteinSlider.addEventListener('input', updateUI);
saltSlider.addEventListener('input', updateUI);
flowSlider.addEventListener('input', updateUI);

// ===================================
// 动画循环
// ===================================
var lastTime = performance.now();

function animate(now) {
  var dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // 自动播放：每4秒切换阶段
  if (autoMode) {
    autoPhaseTimer += dt;
    if (autoPhaseTimer > 4) {
      autoPhaseTimer = 0;
      currentPhase = (currentPhase + 1) % 4;
      setPhase(currentPhase);
    }
  }

  updatePhysics(dt);
  drawSim();
  drawMassSpectrum();

  requestAnimationFrame(animate);
}

// 初始化
updateUI();
requestAnimationFrame(animate);
