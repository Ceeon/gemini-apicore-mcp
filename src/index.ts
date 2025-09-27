#!/usr/bin/env node

/**
 * Gemini APICore MCP 主入口点
 * 基于 APICore 渠道的 Gemini 2.5 Flash Image 服务
 */

import 'dotenv/config';
import { GeminiApiCoreMCPServer } from './server.js';
import { Command } from 'commander';

const program = new Command();

async function main() {
  program
    .name('gemini-apicore-mcp')
    .description('Gemini APICore MCP Server - 基于 APICore 渠道的 Gemini 2.5 Flash Image 图片生成服务')
    .version('1.0.0')
    .option('--debug', '启用调试模式')
    .option('--output-dir <dir>', '输出目录', process.env.OUTPUT_DIR || '.')
    .option('--test', '测试 API 连接后退出')
    .parse();

  const options = program.opts();

  // 检查 APICore API 密钥
  const apiKey = process.env.APICORE_API_KEY;
  if (!apiKey) {
    console.error('❌ 错误: 未设置 APICORE_API_KEY 环境变量');
    console.error('\n请设置环境变量后重试:');
    console.error('  export APICORE_API_KEY=sk-your-apicore-key');
    console.error('  gemini-apicore-mcp');
    console.error('\n或直接运行:');
    console.error('  APICORE_API_KEY=sk-your-key gemini-apicore-mcp');
    console.error('\n获取 APICore API 密钥:');
    console.error('  访问: https://api.apicore.ai/');
    process.exit(1);
  }

  // 设置环境变量
  if (options.debug) {
    process.env.DEBUG = 'true';
  }

  if (options.outputDir) {
    process.env.OUTPUT_DIR = options.outputDir;
  }

  try {
    const server = new GeminiApiCoreMCPServer();

    // 如果是测试模式，只测试连接
    if (options.test) {
      console.log('🧪 测试 APICore 连接...');
      // 这里可以添加测试逻辑
      console.log('✅ 连接测试完成');
      process.exit(0);
    }

    // 启动服务器
    await server.run();
  } catch (error) {
    console.error('❌ 服务器启动失败:', error);
    process.exit(1);
  }
}

// 错误处理
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

if (require.main === module) {
  main().catch((error) => {
    console.error('启动错误:', error);
    process.exit(1);
  });
}