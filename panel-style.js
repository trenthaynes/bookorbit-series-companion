"use strict";

const PANEL_STYLE = `
:host {
  all: initial;
  font: 14px/1.45 system-ui,sans-serif;
  color: #e9eef8;
}
* {
  box-sizing: border-box;
}
button,
input,
a {
  font: inherit;
}
button {
  cursor: pointer;
}
button:disabled,
input:disabled {
  opacity: .65;
  cursor: wait;
}
a {
  color: #8dbafc;
}
.bsc-launch {
  position: fixed;
  right: 22px;
  bottom: 22px;
  z-index: 2147483000;
  padding: 12px 17px;
  border: 1px solid #86aff9;
  border-radius: 999px;
  background: #345cca;
  color: white;
  box-shadow: 0 7px 24px #0007;
  font-weight: 650;
}
.bsc-panel {
  position: fixed;
  z-index: 2147483001;
  right: 18px;
  top: 18px;
  bottom: 18px;
  width: min(420px,calc(100vw - 36px));
  display: flex;
  flex-direction: column;
  border: 1px solid #46516b;
  border-radius: 16px;
  background: #171c28;
  color: #e9eef8;
  box-shadow: 0 16px 48px #0009;
  overflow: hidden;
}
.bsc-panel[hidden] {
  display: none;
}
.bsc-panel header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px;
  border-bottom: 1px solid #394255;
  background: #20283a;
}
.bsc-panel header strong {
  display: block;
  font-size: 17px;
}
.bsc-panel header small {
  display: block;
  color: #a9b5cc;
}
.bsc-close {
  background: none;
  color: #e9eef8;
  border: 0;
  font-size: 26px;
  line-height: 1;
}
.bsc-main {
  padding: 16px;
  overflow-y: auto;
}
.bsc-search {
  display: flex;
  gap: 8px;
  align-items: end;
}
.bsc-search label {
  display: block;
  flex: 1;
  min-width: 0;
  font-weight: 600;
}
.bsc-search input {
  display: block;
  width: 100%;
  margin-top: 5px;
  padding: 9px;
  border-radius: 8px;
  border: 1px solid #67738c;
  background: #101521;
  color: #fff;
}
.bsc-search button {
  padding: 9px 12px;
  border: 1px solid #6686d8;
  border-radius: 8px;
  background: #345cca;
  color: #fff;
}
.bsc-toolbar {
  display: flex;
  justify-content: space-between;
  margin-top: 12px;
}
.bsc-link {
  border: 0;
  background: none;
  color: #a8c9ff;
  padding: 0;
  text-decoration: underline;
}
.bsc-message {
  color: #d5def1;
  margin: 16px 0 10px;
}
.bsc-error {
  color: #ffb4ab;
}
.bsc-result {
  display: block;
  width: 100%;
  text-align: left;
  margin: 7px 0;
  padding: 10px;
  border: 1px solid #46516b;
  border-radius: 8px;
  background: #252d3e;
  color: #fff;
}
.bsc-result strong,
.bsc-result span {
  display: block;
}
.bsc-result span,
.bsc-book small,
.bsc-sub,
.bsc-note,
.bsc-foot {
  color: #a9b5cc;
  font-size: 12px;
}
.bsc-book {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  border-bottom: 1px solid #343d4f;
  padding: 10px 2px;
  cursor: pointer;
}
.bsc-book input {
  margin-top: 4px;
  accent-color: #8cb3ff;
}
.bsc-book strong,
.bsc-book small {
  display: block;
}
.bsc-book strong {
  font-weight: 600;
}
.bsc-book small {
  margin-top: 3px;
}
.bsc-source {
  display: inline-block;
  margin-top: 14px;
}
.bsc-foot {
  margin-top: 20px;
  border-top: 1px solid #343d4f;
  padding-top: 12px;
}
.bsc-filter {
  display: block;
  margin-top: 12px;
  font-weight: 600;
}
.bsc-filter select {
  display: block;
  width: 100%;
  margin-top: 5px;
  padding: 8px;
  border: 1px solid #67738c;
  border-radius: 8px;
  background: #101521;
  color: #fff;
  font: inherit;
}
.bsc-unknown {
  display: block;
  margin-top: 8px;
  font-size: 12px;
}
.bsc-unknown input {
  accent-color: #8cb3ff;
}
.bsc-search {
  flex-wrap: wrap;
}
.bsc-search label {
  flex: 1 1 45%;
}
.bsc-search input[type=text] {
  display: block;
  width: 100%;
  margin-top: 5px;
  padding: 9px;
  border-radius: 8px;
  border: 1px solid #67738c;
  background: #101521;
  color: #fff;
}
.bsc-author-wrap {
  position: relative;
  display: block;
}
.bsc-search .bsc-author-wrap input {
  padding-right: 30px;
}
.bsc-search .bsc-clear-author {
  position: absolute;
  right: 5px;
  top: 50%;
  transform: translateY(-50%);
  padding: 0 5px;
  border: 0;
  background: transparent;
  color: #d5def1;
  font-size: 20px;
  line-height: 1;
}
.bsc-save {
  padding: 8px 10px;
  border: 1px solid #6686d8;
  border-radius: 8px;
  background: #345cca;
  color: #fff;
  text-align: left;
}
.bsc-book {
  justify-content: space-between;
  cursor: default;
}
.bsc-book-label {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  flex: 1;
  cursor: pointer;
  min-width: 0;
}
.bsc-excluded .bsc-book-label {
  opacity: .6;
}
.bsc-exclude {
  flex: none;
  border: 1px solid #67738c;
  border-radius: 6px;
  padding: 3px 7px;
  background: transparent;
  color: #d5def1;
  font-size: 12px;
}
.bsc-exclude-all,
.bsc-restore-all {
  display: inline-block;
  margin: 10px 8px 10px 0;
  border: 1px solid #67738c;
  border-radius: 6px;
  padding: 6px 10px;
  background: transparent;
  color: #d5def1;
}
.bsc-sync {
  margin: 14px 0;
  padding: 10px;
  border: 1px solid #46516b;
  border-radius: 8px;
}
.bsc-sync label {
  display: block;
  font-weight: 600;
}
.bsc-sync input {
  display: block;
  width: 100%;
  margin: 5px 0 8px;
  padding: 7px;
  background: #101521;
  color: #fff;
  border: 1px solid #67738c;
  border-radius: 6px;
}
.bsc-sync button {
  padding: 6px 9px;
  background: #345cca;
  color: #fff;
  border: 1px solid #6686d8;
  border-radius: 6px;
}
.bsc-review {
  font-size: 13px;
}
.bsc-review p {
  margin: 8px 0;
}
`;

const MISSING_STYLE = `
:host {
  display: block;
  color: inherit;
  font: inherit;
}
section {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid #8886;
}
h3 {
  font-size: 1rem;
  font-weight: 650;
  margin: 0 0 .35rem;
}
p {
  font-size: .8rem;
  opacity: .75;
  margin: 0 0 .75rem;
}
.cards {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.card {
  width: 156px;
  max-width: 100%;
  min-height: 100px;
  box-sizing: border-box;
  border: 1px dashed #8889;
  border-radius: 9px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.card strong {
  font-size: .9rem;
  line-height: 1.3;
}
.number,
.badge {
  font-size: .75rem;
  opacity: .8;
}
.badge {
  margin-top: auto;
}
`;
