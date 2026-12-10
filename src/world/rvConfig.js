export const RV_FLOOR = 1.05;

// 房车横向约 1.73 倍、纵向约 1.70 倍，两层可用面积接近旧版的 3 倍。
export const RV_BODY = {
  halfWidth: 2.45,
  halfLength: 7.8,
  floor: RV_FLOOR,
  ceiling: 3.28,
  wallTop: 3.32,
  upperFloor: 3.62,
  upperCeiling: 6.0,
  upperWallTop: 6.16,
  roofTop: 6.3,
};

// 楼梯移到车尾，入口不再被厨房台面挡住；同时加宽、降低单级高度。
// 楼梯前 1.2m 也属于开井，站在楼梯脚下抬头就能看到二楼，不会被一楼天花板压住。
export const RV_STAIR_WELL_FRONT = 2.6;

export const RV_STAIR = {
  xMin: -2.15,
  xMax: -0.22,
  startZ: 3.8,
  endZ: 6.9,
  steps: 12,
  startY: RV_FLOOR,
  endY: RV_BODY.upperFloor,
};

export const RV_INNER = {
  xMin: -2.3,
  xMax: 2.3,
  zMin: -7.6,
  zMax: 7.6,
};
