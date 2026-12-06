// Shared field symbols used by the map and the camera-facing 3D markers.
export function drawSymbol(ctx, kind, value) {
  const ellipse = (x,y,rx,ry,color) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2); ctx.fill();
  };
  const polygon = (points, color) => {
    ctx.fillStyle = color; ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.closePath(); ctx.fill();
  };
  if (kind === "carrot") {
    ctx.save(); ctx.rotate(.42);
    polygon([[-3,-7],[-9,-16],[-4,-15],[0,-9],[0,-19],[4,-18],[3,-9],[9,-16],[10,-12],[3,-5]], "#91cd74");
    polygon([[-6,-7],[5,-8],[6,-3],[0,15],[-5,3]], ["#ffac50","#e9c16d","#d09ac7"][value-1]);
    ctx.restore();
  } else if (kind === "cave") {
    polygon([[-19,12],[-16,-3],[-8,-14],[4,-17],[14,-10],[20,12]], "#adb6a1");
    ellipse(0,5,10,12,"#222c2a");
    polygon([[-18,11],[19,11],[19,15],[-18,15]], "#88947b");
  } else {
    ellipse(-11,-11,6,6,"#ac754b"); ellipse(11,-11,6,6,"#ac754b");
    ellipse(0,0,16,15,"#c38a58"); ellipse(0,6,8,6,"#e1ba86");
    ellipse(-6,-3,2,2,"#221e18"); ellipse(6,-3,2,2,"#221e18"); ellipse(0,3,3,2,"#221e18");
  }
}

export function bearObjects(game) {
  if (!game || game.phase === "ended") return [];
  function item(type, point, key, value) {
    const zone = type === "danger";
    const size = zone ? game.radius*2 : type === "carrot" ? 1.45 : 2.6;
    return {
      id: "bear/" + game.id + "/" + key, subtype:type, kind:zone ? "cylinder" : "billboard",
      anchorKey:game.anchor, state:{active:true}, rotation:{x:0,y:0,z:0},
      scale:{x:size,y:zone ? .04 : size,z:zone ? size : 1},
      position:{x:point.x,y:zone ? -1.46 : -1.5 + size/2,z:point.z},
      metadata:{encounter:true,value,selectable:type === "carrot" || type === "cave", radius:game.radius},
      visual:{color:zone ? "#ff403e" : "#ffffff", opacity:zone ? .64 : 1}
    };
  }
  return [...game.marks.map((p,i) => item("danger",p,"zone"+i)),
    ...game.carrots.map(c => item("carrot",c,c.id,c.value)),
    game.bear ? item("bear",game.bear,"bear") : item("cave",game.cave,"cave")];
}
