var FAIL_COLORS = {
    "Wrong Answer": "var(--fail-wa)",
    "Time Limit Exceeded": "var(--fail-tle)",
    "Runtime Error": "var(--fail-re)",
    "Memory Limit Exceeded": "var(--fail-mle)",
  };
  function failColor(label) { return FAIL_COLORS[label] || "var(--fail-other)"; }

  var TAG_PALETTE = ["#5ad4e6","#3ecf6e","#f5a623","#f0616b","#a988f5","#56b6e5","#e6b85a","#9be65a"];

  function donutChart(dataMap, colorFn, size) {
    size = size || 130;
    var entries = Object.entries(dataMap).filter(function(e){ return e[1] > 0; });
    var total = entries.reduce(function(s,e){ return s + e[1]; }, 0);
    if (total === 0) return "<div class='loading'>No data</div>";

    var r = size/2, cx = r, cy = r, innerR = r * 0.6;
    var angle = -90;
    var paths = [];

    entries.forEach(function(entry, i) {
      var label = entry[0], value = entry[1];
      var frac = value/total, sweep = frac*360;
      var a1 = angle, a2 = angle + sweep;
      var x1 = cx + r*Math.cos(Math.PI/180*a1), y1 = cy + r*Math.sin(Math.PI/180*a1);
      var x2 = cx + r*Math.cos(Math.PI/180*a2), y2 = cy + r*Math.sin(Math.PI/180*a2);
      var ix1 = cx + innerR*Math.cos(Math.PI/180*a1), iy1 = cy + innerR*Math.sin(Math.PI/180*a1);
      var ix2 = cx + innerR*Math.cos(Math.PI/180*a2), iy2 = cy + innerR*Math.sin(Math.PI/180*a2);
      var largeArc = sweep > 180 ? 1 : 0;
      var color = colorFn(label, i);
      paths.push(
        "<path d='M "+ix1.toFixed(2)+" "+iy1.toFixed(2)+
        " L "+x1.toFixed(2)+" "+y1.toFixed(2)+
        " A "+r+" "+r+" 0 "+largeArc+" 1 "+x2.toFixed(2)+" "+y2.toFixed(2)+
        " L "+ix2.toFixed(2)+" "+iy2.toFixed(2)+
        " A "+innerR+" "+innerR+" 0 "+largeArc+" 0 "+ix1.toFixed(2)+" "+iy1.toFixed(2)+
        " Z' fill='"+color+"'/>"
      );
      angle = a2;
    });

    var legend = entries.map(function(entry, i) {
      var label = entry[0], value = entry[1];
      var pct = Math.round((value/total)*100);
      return "<div class='legend-item'><span class='swatch' style='background:"+colorFn(label,i)+"'></span>"+label+" — "+value+" ("+pct+"%)</div>";
    }).join("");

    return "<div class='donut-wrap'><svg width='"+size+"' height='"+size+"' viewBox='0 0 "+size+" "+size+"'>"+paths.join("")+"</svg><div class='legend'>"+legend+"</div></div>";
  }

  function diffBars(dataMap, colorFn) {
    var entries = Object.entries(dataMap).sort(function(a,b){ return b[1]-a[1]; });
    if (entries.length === 0) return "<div class='loading'>No data</div>";
    var max = Math.max.apply(null, entries.map(function(e){ return e[1]; }));
    return entries.map(function(entry, i) {
      var label = entry[0], value = entry[1];
      var pct = max > 0 ? (value/max*100) : 0;
      var color = colorFn(label, i);
      return "<div class='diffbar-row'>"+
        "<div class='diffbar-label'>"+label+"</div>"+
        "<div class='diffbar-track'><div class='diffbar-fill' style='width:"+pct.toFixed(1)+"%; background:"+color+"'></div></div>"+
        "<div class='diffbar-value'>"+value+"</div>"+
      "</div>";
    }).join("");
  }

  var DIFF_COLORS = { Easy: "#3ecf6e", Medium: "#f5a623", Hard: "#f0616b", unknown: "#6b7180" };

  function monthTrendChart(monthlyActivity, width) {
    width = width || 1000;
    var months = Object.keys(monthlyActivity || {});
    if (months.length === 0) return "<div class='loading'>Not enough dated activity to chart.</div>";

    var diffs = ["Easy", "Medium", "Hard"];
    var totals = months.map(function(m) {
      return diffs.reduce(function(sum, d) { return sum + ((monthlyActivity[m][d] || {}).attempted || 0); }, 0);
    });
    var maxTotal = Math.max.apply(null, totals.concat([1]));

    var chartHeight = 160;
    var barGap = 6;
    var barWidth = Math.max(10, Math.floor((width - months.length * barGap) / months.length));
    var actualWidth = months.length * (barWidth + barGap);

    var bars = months.map(function(m, i) {
      var x = i * (barWidth + barGap);
      var yCursor = chartHeight;
      var segs = diffs.map(function(d) {
        var val = ((monthlyActivity[m][d] || {}).attempted) || 0;
        if (val === 0) return "";
        var h = (val / maxTotal) * chartHeight;
        yCursor -= h;
        return "<rect x='" + x + "' y='" + yCursor.toFixed(1) + "' width='" + barWidth + "' height='" + h.toFixed(1) + "' fill='" + DIFF_COLORS[d] + "' rx='2'/>";
      }).join("");
      return segs;
    }).join("");

    // Sparse x-axis labels so it doesn't get crowded on many months
    var labelStep = Math.max(1, Math.ceil(months.length / 8));
    var labels = months.map(function(m, i) {
      if (i % labelStep !== 0) return "";
      var x = i * (barWidth + barGap);
      return "<text x='" + x + "' y='" + (chartHeight + 16) + "' font-size='10' fill='#7d8296' font-family='ui-monospace,monospace'>" + m.slice(2) + "</text>";
    }).join("");

    var legend =
      "<div class='legend' style='flex-direction:row; gap:16px; margin-top:10px;'>" +
      diffs.map(function(d) {
        return "<div class='legend-item'><span class='swatch' style='background:" + DIFF_COLORS[d] + "'></span>" + d + "</div>";
      }).join("") +
      "</div>";

    return "<svg width='" + actualWidth + "' height='" + (chartHeight + 24) + "' viewBox='0 0 " + actualWidth + " " + (chartHeight + 24) + "'>" + bars + labels + "</svg>" + legend;
  }


  function computeStats(struggleList) {
    var difficulty = {}, failureTypes = {}, tagCounts = {};
    struggleList.forEach(function(p) {
      var d = p.difficulty || "unknown";
      difficulty[d] = (difficulty[d]||0)+1;
      (p.failure_types||[]).forEach(function(f){ failureTypes[f] = (failureTypes[f]||0)+1; });
      (p.tags||[]).forEach(function(t){ tagCounts[t] = (tagCounts[t]||0)+1; });
    });
    var topTags = Object.fromEntries(Object.entries(tagCounts).sort(function(a,b){return b[1]-a[1];}).slice(0,8));
    var neverSolved = struggleList.filter(function(p){ return !p.solved; }).length;
    var eventuallySolved = struggleList.length - neverSolved;
    return { difficulty: difficulty, failureTypes: failureTypes, topTags: topTags, neverSolved: neverSolved, eventuallySolved: eventuallySolved };
  }

  // --- Minimal markdown renderer for the LLM's narrative output.
  // Handles: **bold**, "**Heading:**" as section headers, numbered lists
  // (1. 2. 3.), and paragraph breaks. Deliberately narrow — this is not a
  // general markdown parser, just enough for the coaching-response shape
  // the prompt asks the model for.
  function escapeHtml(s) {
    return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }

  function inlineBold(s) {
    return s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }

  function renderNarrative(raw) {
    if (!raw) return "<div class='loading'>(no analysis text returned)</div>";

    var lines = raw.split(/\r?\n/);
    var html = [];
    var listBuffer = [];

    function flushList() {
      if (listBuffer.length) {
        html.push("<ul class='n-list'>" + listBuffer.join("") + "</ul>");
        listBuffer = [];
      }
    }

    lines.forEach(function(line) {
      var trimmed = line.trim();
      if (trimmed === "") return;

      // Section header, e.g. "**Recurring conceptual weak points:**"
      var headerMatch = trimmed.match(/^\*\*(.+?)\*\*:?$/);
      if (headerMatch) {
        flushList();
        html.push("<div class='n-section'>" + escapeHtml(headerMatch[1]).replace(/:$/, "") + "</div>");
        return;
      }

      // Numbered list item, e.g. "1. **Inefficient use...**: explanation"
      var numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
      if (numMatch) {
        var idx = numMatch[1];
        var body = inlineBold(escapeHtml(numMatch[2]));
        listBuffer.push("<li><span class='n-idx'>" + idx.padStart(2,"0") + "</span><span>" + body + "</span></li>");
        return;
      }

      // Regular paragraph line
      flushList();
      html.push("<p class='n-para'>" + inlineBold(escapeHtml(trimmed)) + "</p>");
    });

    flushList();
    return html.join("");
  }

  chrome.storage.local.get(["lc_report"], function(data) {
    var report = data.lc_report;
    if (!report) {
      document.getElementById("title").textContent = "No report found";
      document.getElementById("subtitle").textContent = "Run the analysis from the extension popup first.";
      document.getElementById("termline").textContent = "no data — waiting for input";
      document.getElementById("narrativeText").textContent = "";
      return;
    }

    var username = report.username, struggleList = report.struggleList,
        totalSubmissions = report.totalSubmissions, llmText = report.llmText,
        monthlyActivity = report.monthlyActivity || {};

    document.title = username + " — Coaching Report";
    document.getElementById("title").textContent = username + "'s Coaching Report";
    document.getElementById("subtitle").textContent =
      struggleList.length + " struggle-bucket problems out of " + totalSubmissions + " total submissions";
    document.getElementById("termline").textContent =
      "$ leetanalyze --user=" + username + " --submissions=" + totalSubmissions + "  →  done";

    var stats = computeStats(struggleList);

    document.getElementById("statStrip").innerHTML =
      "<div class='stat'><div class='num'>" + totalSubmissions + "</div><div class='label'>TOTAL SUBMISSIONS</div></div>" +
      "<div class='stat'><div class='num'>" + struggleList.length + "</div><div class='label'>STRUGGLE-BUCKET PROBLEMS</div></div>" +
      "<div class='stat pass'><div class='num'>" + stats.eventuallySolved + "</div><div class='label'>EVENTUALLY SOLVED</div></div>" +
      "<div class='stat fail'><div class='num'>" + stats.neverSolved + "</div><div class='label'>NEVER SOLVED</div></div>";

    document.getElementById("trendChart").innerHTML = monthTrendChart(monthlyActivity);

    document.getElementById("difficultyChart").innerHTML = donutChart(
      stats.difficulty,
      function(label){ return label === "Easy" ? "#3ecf6e" : label === "Medium" ? "#f5a623" : label === "Hard" ? "#f0616b" : "#6b7180"; }
    );

    document.getElementById("failureChart").innerHTML = diffBars(stats.failureTypes, failColor);

    document.getElementById("tagChart").innerHTML = diffBars(
      stats.topTags,
      function(label, i){ return TAG_PALETTE[i % TAG_PALETTE.length]; }
    );

    document.getElementById("resolutionChart").innerHTML = donutChart(
      { "Eventually solved": stats.eventuallySolved, "Never solved": stats.neverSolved },
      function(label){ return label === "Eventually solved" ? "#3ecf6e" : "#f0616b"; }
    );

    document.getElementById("narrativeText").innerHTML = renderNarrative(llmText);
    document.getElementById("narrativeText").classList.remove("loading");
  });
