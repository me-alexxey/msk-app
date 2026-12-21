import { useState } from 'react';
import { OutlinedTextField, Icon, IconButton } from './components/material';

export function SearchBar({ onSearch }) {
  const [query, setQuery] = useState('');

  const handleInput = (e) => {
    const val = e.target.value;
    setQuery(val);
    onSearch?.(val);
  };

  const handleClear = () => {
    setQuery('');
    onSearch?.('');
  };

  return (
    <OutlinedTextField
      placeholder="Улица или район"
      value={query}
      onInput={handleInput}
      type="search"
      style={{
        width: '100%',
        maxWidth: '480px',
        '--md-outlined-text-field-container-shape': '28px',
        '--md-outlined-text-field-outline-width': '1px',
      }}
    >
      <Icon slot="leading-icon">search</Icon>

      {query && (
        <IconButton slot="trailing-icon" onClick={handleClear} aria-label="Очистить">
          <Icon>close</Icon>
        </IconButton>
      )}
    </OutlinedTextField>
  );
}
