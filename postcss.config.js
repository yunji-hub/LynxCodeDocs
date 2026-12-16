export default {
  plugins: {
    'postcss-import': {},
    'tailwindcss/nesting': 'postcss-nesting',
    tailwindcss: {},
    autoprefixer: {},
    // 'postcss-preset-env': {
    //   browsers: 'last 2 versions, not dead, > 0.2%, Android > 39, Chrome >= 60, Safari >= 10.1, iOS >= 10.3, Firefox >= 54, Edge >= 15' // 按需设定最低 Chrome 版本
    // }
  },
};
