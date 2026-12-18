const mime = require('mime-types');
const {createHash} = require('node:crypto');
const utils = require('../lib/utils');
const ContentManager = require('./base/ContentManager');

/**
 * Управляет ресурсами схемы на диске и на BI-сервере.
 * Для синхронизации использует общий путь вида /ds_test/images/icon.svg.
 * На диске путь внутри схемы соответствует имени файла, на сервере — полю alt_id.
 *
 * @extends ContentManager
 */
class ResourceManager extends ContentManager {
  /**
   * Возвращает хеш содержимого из метаданных, полученных при вызове enumerate().
   * Если сервер создал пустой ресурс по одним метаданным и вернул content_hash = null,
   * вычисляет MD5 пустой последовательности байтов.
   *
   * @param {string} path Путь ресурса, полученный из createPath().
   * @returns {string|null|undefined} Хеш ресурса, null для локальной платформы
   *   или undefined, если серверные метаданные или поле content_hash отсутствуют.
   */
  getContentHash(path) {
    if (this.platform.type !== 'server') return null;
    const metadata = this.fileMetadata.get(path);
    if (metadata?.content_length === 0 && metadata.content_hash === null) return createHash('md5').digest('hex');
    return metadata?.content_hash;
  }

  /**
   * Читает ресурс как последовательность байтов. Содержимое файлов JSON, JSON5
   * и YAML сохраняет без разбора и повторной сериализации.
   *
   * @param {string} resource Путь ресурса, полученный из createPath().
   * @returns {Promise<Buffer|null>} Содержимое файла или null, если ресурс не найден.
   */
  async getContent(resource) {
    const path = this.platform.type === 'server' ? `srv/resources${resource}` : resource;
    return await this.platform.readFile(path, { responseType: 'arraybuffer' });
  }

  /**
   * Создаёт локальный файл или серверный ресурс.
   * Для пустого файла, в том числе .gitkeep, на сервере достаточно создать
   * запись с метаданными. Старые версии сервера отклоняют PUT с пустым телом.
   *
   * @param {string} path Путь ресурса, полученный из createPath().
   * @param {string|Buffer} content Содержимое нового ресурса.
   * @returns {Promise<void>} Завершается после создания ресурса.
   */
  async createContent(path, content) {
    if (this.platform.type === 'server') {
      const [schemaName, altId] = utils.splitResource(path);

      const metaUrl = `api/db/${schemaName}.resources/`;
      await this.platform.writeFile(metaUrl, {alt_id: altId, content_type: this._getContentType(altId)});

      if ((Buffer.isBuffer(content) && content.length === 0) || content === '') return;
      await this.updateContent(path, content)
    } else {
      await this.platform.writeFile(path, content);
    }
  }

  /**
   * Заменяет содержимое ресурса. При записи пустой строки или пустого Buffer
   * очищает поле content в таблице _resources, сохраняя идентификатор и права
   * доступа. Размер и хеш обновляют триггеры базы данных.
   *
   * @param {string} path Путь ресурса, полученный из createPath().
   * @param {string|Buffer} content Новое содержимое ресурса.
   * @returns {Promise<void>} Завершается после обновления ресурса.
   */
  async updateContent(path, content) {
    if (this.platform.type === 'server') {
      const [schemaName, altId] = utils.splitResource(path);
      const id = await this._getResourceId(path);

      if ((Buffer.isBuffer(content) && content.length === 0) || content === '') {
        await this.platform.updateFile(`api/db/${schemaName}._resources/${id}`, {content: ''});
        return;
      }

      const url = `srv/resources/${schemaName}/${id}`;
      const response = await this.platform.updateFile(url, content, { headers: { 'Content-Type': this._getContentType(altId) }});

      if (response.statusText === 'OK' && mime.lookup(altId)?.includes?.('application/json')) {
        const metaUrl = `api/db/${schemaName}.resources/${id}`;
        await this.platform.updateFile(metaUrl, { 'content_type': 'application/json' });
      }
    } else {
      await this.platform.updateFile(path, content);
    }
  }

  /**
   * Удаляет локальный файл по пути или серверный ресурс по идентификатору.
   *
   * @param {string} path Путь ресурса, полученный из createPath().
   * @returns {Promise<void>} Завершается после удаления ресурса.
   */
  async deleteContent(path) {
    if (this.platform.type === 'server') {
      const [schemaName] = utils.splitResource(path);
      const id = await this._getResourceId(path);
      const url = `api/db/${schemaName}.resources/${id}`;

      await this.platform.deleteFile(url);
    } else {
      await this.platform.deleteFile(path);
    }
  }

  /**
   * Находит ресурс на сервере по имени схемы и значению alt_id.
   *
   * @private
   * @param {string} resource Путь ресурса, полученный из createPath().
   * @returns {Promise<number>} Идентификатор первой найденной записи.
   * @throws {Error} Если в схеме нет ресурса с указанным alt_id.
   */
  async _getResourceId(resource) {
    const [schemaName, altId] = utils.splitResource(resource);
    const metaUrl = `api/db/${schemaName}.resources/.filter(alt_id='${altId}')`;
    const metaData = await this.platform.readFile(metaUrl, { responseType: 'json' });

    if (!metaData.length) {
      throw new Error(`Not found resource in ${schemaName} with alt_id=${altId} (${metaUrl})`);
    }
    return metaData[0].id;
  }

  /**
   * Определяет MIME-тип для загрузки по расширению файла.
   * JSON передаёт как text/plain. После успешной загрузки updateContent()
   * устанавливает в метаданных application/json.
   *
   * @private
   * @param {string} altId Путь к файлу внутри схемы.
   * @returns {string} MIME-тип для загрузки или application/octet-stream,
   *   если тип определить не удалось.
   */
  _getContentType(altId) {
    try {
      const mimeType = mime.lookup(altId) || 'application/octet-stream';
      return mimeType === 'application/json' ? 'text/plain' : mimeType;
    } catch (error) {
      return 'application/octet-stream';
    }
  }

  /**
   * Указывает, где enumerate() должен искать ресурсы схемы.
   *
   * @returns {string} Имя таблицы resources на сервере или пустая строка
   *   для поиска от корня локального каталога схемы.
   */
  getDirName() {
    return this.platform.type === 'server' ? 'resources' : '';
  }

  /**
   * Формирует путь для синхронизации, заменяя разделители на /
   * и кодируя каждый сегмент имени файла через encodeURIComponent().
   * Пропускает корневой .gitkeep и каталоги конфигурации .cubes и topic.<номер>.
   *
   * @param {string} schemaName Имя схемы.
   * @param {string|{alt_id: string}} resource Относительный путь локального файла
   *   или серверная запись с полем alt_id.
   * @returns {string|null} Путь с именем схемы или null для пропуска файла.
   */
  createPath(schemaName, resource) {
    const fileName = typeof resource === 'string' ? resource : resource.alt_id;
    if (fileName === '.gitkeep') return null;
    if (fileName.startsWith('.cubes/') || fileName.startsWith('.cubes\\') || /^topic\.\d+[\\/]/.test(fileName)) return null;
    return `/${schemaName}/${utils.encodePath(fileName)}`;
  }
}

module.exports = ResourceManager;
