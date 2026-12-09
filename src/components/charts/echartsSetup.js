import * as echarts from 'echarts/core';
import { LineChart, BarChart, PieChart } from 'echarts/charts';
import {
  GraphicComponent,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkPointComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { LabelLayout } from 'echarts/features';

echarts.use([
  LineChart,
  BarChart,
  PieChart,
  GraphicComponent,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkPointComponent,
  LabelLayout,
  CanvasRenderer,
]);

export default echarts;
