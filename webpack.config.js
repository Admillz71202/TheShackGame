const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');

module.exports = (env, argv) => {
  const isDev = argv.mode === 'development';

  return {
    entry: './src/main.ts',
    target: 'electron-renderer',
    devtool: isDev ? 'source-map' : false,
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: 'bundle.js',
      clean: true,
    },
    resolve: {
      extensions: ['.ts', '.js', '.json'],
      alias: {
        '@data': path.resolve(__dirname, 'src/data'),
        '@systems': path.resolve(__dirname, 'src/systems'),
        '@scenes': path.resolve(__dirname, 'src/scenes'),
        '@entities': path.resolve(__dirname, 'src/entities'),
        '@ui': path.resolve(__dirname, 'src/ui'),
        '@utils': path.resolve(__dirname, 'src/utils'),
      },
    },
    module: {
      rules: [
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          test: /\.css$/,
          use: [MiniCssExtractPlugin.loader, 'css-loader'],
        },
        {
          test: /\.(png|jpg|gif|svg|webp)$/,
          type: 'asset/resource',
          generator: { filename: 'assets/images/[name][ext]' },
        },
        {
          test: /\.(mp3|ogg|wav)$/,
          type: 'asset/resource',
          generator: { filename: 'assets/audio/[name][ext]' },
        },
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: './src/index.html',
        filename: 'index.html',
      }),
      new MiniCssExtractPlugin({ filename: 'styles.css' }),
      new CopyWebpackPlugin({
        patterns: [
          { from: 'assets', to: 'assets', noErrorOnMissing: true },
        ],
      }),
    ],
    performance: { hints: false },
  };
};
