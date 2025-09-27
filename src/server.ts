/**
 * Gemini APICore MCP 服务器
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js';
import { ApiCoreClient } from './apicore-client.js';

export class GeminiApiCoreMCPServer {
  private server: Server;
  private apiClient: ApiCoreClient;

  constructor() {
    this.server = new Server(
      {
        name: 'gemini-apicore-mcp',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    // 初始化 APICore 客户端
    const apiKey = process.env.APICORE_API_KEY;
    if (!apiKey) {
      throw new Error('❌ 未设置 APICORE_API_KEY 环境变量');
    }

    this.apiClient = new ApiCoreClient({
      apiKey,
      ...(process.env.APICORE_BASE_URL && { baseUrl: process.env.APICORE_BASE_URL }),
    });

    this.setupToolHandlers();
  }

  private setupToolHandlers() {
    // 注册工具列表处理器
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: 'generate_image',
            description: '使用 Gemini 2.5 Flash Image (APICore) 生成图片，支持文生图和图生图两种模式，又被称为 nano banana',
            inputSchema: {
              type: 'object',
              properties: {
                prompt: {
                  type: 'string',
                  description: '图片生成描述文字。文生图模式：直接描述要生成的图片，例如："一只可爱的小猫咪"。图生图模式：基于参考图片的修改描述，例如："画个类似的图片，但改为夜景"',
                },
                image_url: {
                  type: 'string',
                  description: '参考图片的URL地址（可选）。如果提供此参数，将进入图生图模式；如果不提供，则为文生图模式',
                },
                output_dir: {
                  type: 'string',
                  description: '图片保存目录 (可选，默认为环境变量OUTPUT_DIR)',
                },
                save_images: {
                  type: 'boolean',
                  description: '是否自动下载保存图片 (可选，默认为true)',
                },
              },
              required: ['prompt'],
            },
          },
        ],
      };
    });

    // 注册工具调用处理器
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'generate_image':
            return await this.handleGenerateImage(args);

          default:
            throw new McpError(
              ErrorCode.MethodNotFound,
              `未知工具: ${name}`
            );
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);

        return {
          content: [
            {
              type: 'text',
              text: `❌ 错误: ${errorMessage}`,
            },
          ],
        };
      }
    });
  }

  private async handleGenerateImage(args: any) {
    const { prompt, image_url, output_dir, save_images } = args;

    if (!prompt || typeof prompt !== 'string') {
      throw new Error('prompt 参数是必需的，且必须是字符串');
    }

    const options = {
      outputDir: output_dir || process.env.OUTPUT_DIR || '.',
      saveImages: save_images !== false,
      debug: process.env.DEBUG === 'true',
    };

    let result: string;

    if (image_url && typeof image_url === 'string') {
      // 图生图模式
      if (options.debug) {
        console.log('🖼️ 图生图模式，参考图片:', image_url);
      }
      result = await this.apiClient.generateImageFromImage(image_url, prompt, options);
    } else {
      // 文生图模式
      if (options.debug) {
        console.log('📝 文生图模式');
      }
      result = await this.apiClient.generateImageFromText(prompt, options);
    }

    return {
      content: [
        {
          type: 'text',
          text: result,
        },
      ],
    };
  }


  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);

    console.error('🚀 Gemini APICore MCP 服务器已启动');
    console.error('📡 使用 APICore 渠道访问 Gemini 2.5 Flash Image');
    console.error('🔗 连接方式: stdio');
  }
}