/**
 * APICore Gemini 2.5 Flash Image 客户端
 */

import axios, { AxiosInstance } from 'axios';
import fs from 'fs/promises';
import path from 'path';
import {
  ApiCoreConfig,
  ImageGenerationRequest,
  ImageGenerationResponse,
  ProcessingOptions
} from './types.js';

export class ApiCoreClient {
  private client: AxiosInstance;
  private config: ApiCoreConfig;

  constructor(config: ApiCoreConfig) {
    this.config = {
      baseUrl: 'https://api.apicore.ai',
      timeout: 120000,
      maxRetries: 3,
      ...config
    };

    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeout,
      headers: {
        'Authorization': `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'Gemini-APICore-MCP/1.0.0'
      }
    });

    // 添加响应拦截器用于错误处理
    this.client.interceptors.response.use(
      response => response,
      error => {
        if (error.response?.status === 401) {
          throw new Error('APICore API密钥无效，请检查APICORE_API_KEY环境变量');
        }
        if (error.response?.status === 429) {
          throw new Error('API调用频率超限，请稍后重试');
        }
        throw error;
      }
    );
  }

  /**
   * 文生图 - 纯文字生成图片
   */
  async generateImageFromText(prompt: string, options: ProcessingOptions = {}): Promise<string> {
    if (options.debug) {
      console.log('📝 文生图模式，prompt:', prompt);
    }

    const request: ImageGenerationRequest = {
      model: 'gemini-2.5-flash-image',
      prompt: prompt,
      size: '1x1',
      n: 1,
      response_format: 'url'
    };

    return this.generateImage(request, options);
  }

  /**
   * 图生图 - 基于参考图片生成
   */
  async generateImageFromImage(imageUrl: string, prompt: string, options: ProcessingOptions = {}): Promise<string> {
    // 验证URL格式
    if (!this.isUrl(imageUrl)) {
      throw new Error(`无效的图片URL格式: ${imageUrl}`);
    }

    if (options.debug) {
      console.log('🖼️ 图生图模式，参考图片:', imageUrl);
      console.log('🖼️ 图生图prompt:', prompt);
    }

    // 直接使用聊天接口，不经过generateImage方法
    try {
      const chatRequest = {
        model: 'gemini-2.5-flash-image',
        messages: [
          {
            role: 'user',
            content: `${imageUrl} ${prompt}`
          }
        ],
        stream: false
      };

      if (options.debug) {
        console.log('🚀 发送图生图聊天请求到 APICore:', JSON.stringify(chatRequest, null, 2));
        console.log('🔗 请求URL:', `${this.config.baseUrl}/v1/chat/completions`);
        console.log('🔑 API Key前缀:', this.config.apiKey.substring(0, 10) + '...');
      }

      const response = await this.client.post<any>('/v1/chat/completions', chatRequest);

      if (options.debug) {
        console.log('✅ APICore 响应状态:', response.status);
        console.log('✅ APICore 响应:', JSON.stringify(response.data, null, 2));
      }

      const result = response.data;

      if (!result.choices || result.choices.length === 0) {
        throw new Error('APICore 未返回生成的内容');
      }

      const content = result.choices[0].message.content;

      // 从内容中提取图片URL
      const imageUrlMatch = content.match(/https:\/\/[^\s\)]+\.(?:png|jpg|jpeg|gif)/i);

      if (!imageUrlMatch) {
        throw new Error('未能从响应中提取到图片URL');
      }

      const generatedImageUrl = imageUrlMatch[0];
      let resultText = `🎨 图生图成功！\n\n`;
      resultText += `🔗 原图: ${imageUrl}\n`;
      resultText += `🔗 生成图片URL: ${generatedImageUrl}\n`;

      if (options.saveImages !== false) {
        try {
          const savedPath = await this.downloadAndSaveImage(generatedImageUrl, options.outputDir);
          resultText += `💾 已保存到: ${savedPath}\n`;
        } catch (error) {
          console.warn('⚠️ 保存图片失败:', error);
          resultText += `⚠️ 保存失败，但URL可用\n`;
        }
      }

      if (result.usage) {
        resultText += `\n📊 使用统计:\n`;
        resultText += `- 输入tokens: ${result.usage.prompt_tokens}\n`;
        resultText += `- 输出tokens: ${result.usage.completion_tokens}\n`;
        resultText += `- 总tokens: ${result.usage.total_tokens}\n`;
      }

      return resultText;

    } catch (error: any) {
      console.error('❌ 图生图请求失败:', error.message);

      if (error.response) {
        console.error('📊 响应状态:', error.response.status);
        console.error('📄 响应数据:', JSON.stringify(error.response.data, null, 2));
        console.error('📋 响应头:', error.response.headers);

        // 提供更具体的错误信息
        if (error.response.status === 400) {
          throw new Error(`请求参数错误: ${JSON.stringify(error.response.data)}`);
        } else if (error.response.status === 401) {
          throw new Error('API密钥无效，请检查APICORE_API_KEY');
        } else if (error.response.status === 403) {
          throw new Error('API访问被拒绝，请检查权限和配额');
        } else {
          throw new Error(`APICore服务器错误 (${error.response.status}): ${JSON.stringify(error.response.data)}`);
        }
      } else if (error.request) {
        console.error('📡 请求配置:', error.request);
        throw new Error('网络连接失败，请检查网络连接');
      } else {
        throw new Error(`请求配置错误: ${error.message}`);
      }
    }
  }

  /**
   * 通用图片生成方法
   */
  private async generateImage(request: ImageGenerationRequest, options: ProcessingOptions = {}): Promise<string> {
    try {
      // 使用聊天接口调用图片生成模型
      const chatRequest = {
        model: request.model,
        messages: [
          {
            role: 'user',
            content: `请生成一张图片：${request.prompt}`
          }
        ],
        stream: false
      };

      if (options.debug) {
        console.log('🚀 发送聊天请求到 APICore:', JSON.stringify(chatRequest, null, 2));
        console.log('🔗 请求URL:', `${this.config.baseUrl}/v1/chat/completions`);
        console.log('🔑 API Key前缀:', this.config.apiKey.substring(0, 10) + '...');
      }

      const response = await this.client.post<any>('/v1/chat/completions', chatRequest);

      if (options.debug) {
        console.log('✅ APICore 响应状态:', response.status);
        console.log('✅ APICore 响应:', JSON.stringify(response.data, null, 2));
      }

      const result = response.data;

      if (!result.choices || result.choices.length === 0) {
        throw new Error('APICore 未返回生成的内容');
      }

      const content = result.choices[0].message.content;

      // 从内容中提取图片URL
      const imageUrlMatch = content.match(/https:\/\/[^\s\)]+\.(?:png|jpg|jpeg|gif)/i);

      if (!imageUrlMatch) {
        throw new Error('未能从响应中提取到图片URL');
      }

      const imageUrl = imageUrlMatch[0];
      let resultText = `🎨 图片生成成功！\n\n`;
      resultText += `🔗 图片URL: ${imageUrl}\n`;

      if (options.saveImages !== false) {
        try {
          const savedPath = await this.downloadAndSaveImage(imageUrl, options.outputDir);
          resultText += `💾 已保存到: ${savedPath}\n`;
        } catch (error) {
          console.warn('⚠️ 保存图片失败:', error);
          resultText += `⚠️ 保存失败，但URL可用\n`;
        }
      }

      if (result.usage) {
        resultText += `\n📊 使用统计:\n`;
        resultText += `- 输入tokens: ${result.usage.prompt_tokens}\n`;
        resultText += `- 输出tokens: ${result.usage.completion_tokens}\n`;
        resultText += `- 总tokens: ${result.usage.total_tokens}\n`;
      }

      return resultText;

    } catch (error: any) {
      console.error('❌ APICore 请求失败:', error.message);

      if (error.response) {
        console.error('📊 响应状态:', error.response.status);
        console.error('📄 响应数据:', JSON.stringify(error.response.data, null, 2));
        console.error('📋 响应头:', error.response.headers);

        // 提供更具体的错误信息
        if (error.response.status === 400) {
          throw new Error(`请求参数错误: ${JSON.stringify(error.response.data)}`);
        } else if (error.response.status === 401) {
          throw new Error('API密钥无效，请检查APICORE_API_KEY');
        } else if (error.response.status === 403) {
          throw new Error('API访问被拒绝，请检查权限和配额');
        } else {
          throw new Error(`APICore服务器错误 (${error.response.status}): ${JSON.stringify(error.response.data)}`);
        }
      } else if (error.request) {
        console.error('📡 请求配置:', error.request);
        throw new Error('网络连接失败，请检查网络连接');
      } else {
        throw new Error(`请求配置错误: ${error.message}`);
      }
    }
  }

  /**
   * 下载并保存图片
   */
  private async downloadAndSaveImage(url: string, outputDir: string = '.'): Promise<string> {
    try {
      // 确保输出目录存在
      await fs.mkdir(outputDir, { recursive: true });

      // 下载图片
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 30000
      });

      // 生成文件名
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = `gemini-apicore-${timestamp}.jpg`;
      const filePath = path.join(outputDir, fileName);

      // 保存文件
      await fs.writeFile(filePath, response.data);

      return filePath;
    } catch (error: any) {
      console.error('下载图片失败:', error);
      throw new Error(`下载图片失败: ${error.message}`);
    }
  }

  /**
   * 验证是否为有效URL
   */
  private isUrl(text: string): boolean {
    try {
      // 检查是否以 http:// 或 https:// 开头
      if (!text.trim().startsWith('http://') && !text.trim().startsWith('https://')) {
        return false;
      }
      const url = new URL(text.trim());
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }

  /**
   * 测试 API 连接
   */
  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      // 检查API密钥是否存在
      if (!this.config.apiKey || this.config.apiKey === 'sk-your-apicore-key') {
        return {
          success: false,
          message: 'API密钥未设置或为默认值，请设置正确的APICORE_API_KEY'
        };
      }

      console.log('🧪 测试APICore连接...');
      console.log('🔗 URL:', `${this.config.baseUrl}/v1/chat/completions`);
      console.log('🔑 API Key前缀:', this.config.apiKey.substring(0, 10) + '...');

      // 发送一个简单的测试请求
      const response = await this.client.post('/v1/chat/completions', {
        model: 'gemini-2.5-flash-image',
        messages: [
          {
            role: 'user',
            content: 'test connection'
          }
        ],
        stream: false
      });

      if (response.status === 200) {
        return {
          success: true,
          message: 'APICore连接测试成功！API工作正常。'
        };
      } else {
        return {
          success: false,
          message: `意外的响应状态: ${response.status}`
        };
      }
    } catch (error: any) {
      console.error('API连接测试失败:', error);

      if (error.response) {
        return {
          success: false,
          message: `连接失败 (${error.response.status}): ${JSON.stringify(error.response.data)}`
        };
      } else {
        return {
          success: false,
          message: `连接测试出错: ${error.message}`
        };
      }
    }
  }
}